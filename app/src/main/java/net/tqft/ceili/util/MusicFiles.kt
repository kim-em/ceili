package net.tqft.ceili.util

import android.content.ContentUris
import android.content.Context
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import java.io.File

/**
 * Resolves on-disk music files. We use the public Music folder so that files
 * pushed via `adb push` (as the shell user) are readable by the app:
 *   /storage/emulated/0/Music/Matt Cunningham/<album>/<filename>.<ext>
 *
 * Reads need READ_MEDIA_AUDIO. Writes (downloads) into the public Music dir
 * are allowed without permission on Android 10+ since this is a shared media
 * collection directory.
 */
object MusicFiles {

    private val EXTS = listOf("webm", "m4a", "opus", "mp4", "mp3")

    fun musicRoot(@Suppress("UNUSED_PARAMETER") context: Context): File =
        File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "Matt Cunningham")
            .apply { mkdirs() }

    fun albumDir(context: Context, album: String): File =
        File(musicRoot(context), album).apply { mkdirs() }

    /**
     * Locate a content:// URI via MediaStore. Files must have been indexed by
     * MediaScanner first (see [scanCandidatesForTrack]).
     *
     * We query MediaStore.Files (not just Audio), because YouTube delivers .webm
     * containers that MediaStore indexes under the video MIME type even though
     * they're audio-only opus.
     */
    fun uriFor(context: Context, album: String, title: String): Uri? {
        val sanitizedTitle = title.replace('/', '_')
        val relPathPrefix = "Music/Matt Cunningham/$album"

        val collection = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL)
        val proj = arrayOf(
            MediaStore.Files.FileColumns._ID,
            MediaStore.Files.FileColumns.DISPLAY_NAME,
        )
        val sel = "${MediaStore.Files.FileColumns.RELATIVE_PATH} LIKE ?"
        val args = arrayOf("$relPathPrefix%")

        try {
            context.contentResolver.query(collection, proj, sel, args, null)?.use { cur ->
                val idIdx = cur.getColumnIndexOrThrow(MediaStore.Files.FileColumns._ID)
                val nameIdx = cur.getColumnIndexOrThrow(MediaStore.Files.FileColumns.DISPLAY_NAME)
                while (cur.moveToNext()) {
                    val name = cur.getString(nameIdx) ?: continue
                    val dot = name.lastIndexOf('.')
                    if (dot <= 0) continue
                    val ext = name.substring(dot + 1).lowercase()
                    if (ext !in EXTS) continue
                    val stem = name.substring(0, dot)
                    val matches = stem == sanitizedTitle ||
                        (stem.indexOf(" - ").let { it > 0 && stem.substring(it + 3) == sanitizedTitle })
                    if (matches) {
                        return ContentUris.withAppendedId(collection, cur.getLong(idIdx))
                    }
                }
            }
        } catch (t: Throwable) {
            android.util.Log.e("Ceili.Files", "uriFor: query failed", t)
        }
        return null
    }

    /** Build candidate "NN - title.<ext>" paths for one track. */
    fun candidatesFor(album: String, title: String, maxIndex: Int = 30): List<String> {
        val safeTitle = title.replace('/', '_')
        val root = "/storage/emulated/0/Music/Matt Cunningham"
        val out = mutableListOf<String>()
        for (ext in EXTS) out += "$root/$album/$safeTitle.$ext"
        for (n in 1..maxIndex) {
            val nn = "%02d".format(n)
            for (ext in EXTS) out += "$root/$album/$nn - $safeTitle.$ext"
        }
        return out
    }

    /**
     * Ask MediaScanner to index the candidate paths for a single track and return
     * the first URI that successfully indexes (typically a `content://media/...`).
     * Suspends until that happens or all callbacks have fired or [timeoutMs] elapses.
     */
    suspend fun scanCandidatesForTrack(
        context: Context,
        album: String,
        title: String,
        timeoutMs: Long = 8_000,
    ): Uri? = kotlinx.coroutines.withTimeoutOrNull(timeoutMs) {
        val paths = candidatesFor(album, title)
        kotlinx.coroutines.suspendCancellableCoroutine<Uri?> { cont ->
            var pending = paths.size
            var resolved = false
            MediaScannerConnection.scanFile(context, paths.toTypedArray(), null) { _, uri ->
                if (uri != null && !resolved && cont.isActive) {
                    resolved = true
                    cont.resume(uri) {}
                    return@scanFile
                }
                pending--
                if (pending <= 0 && !resolved && cont.isActive) {
                    resolved = true
                    cont.resume(null) {}
                }
            }
        }
    }

    /** Where to save a downloaded track. */
    fun targetFor(context: Context, album: String, filenameStem: String): File =
        File(albumDir(context, album), "$filenameStem.m4a")
}

/** Are we likely to have network right now? */
fun android.content.Context.isOnline(): Boolean {
    val cm = getSystemService(android.content.Context.CONNECTIVITY_SERVICE)
        as? android.net.ConnectivityManager ?: return false
    val net = cm.activeNetwork ?: return false
    val caps = cm.getNetworkCapabilities(net) ?: return false
    return caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
        caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED)
}
