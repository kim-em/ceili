package net.tqft.ceili.audio

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.stream.StreamInfo
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Resolves a YouTube video ID to a direct audio stream URL via NewPipeExtractor,
 * and downloads it to disk.
 *
 * Heads-up: NewPipeExtractor breaks periodically when YouTube changes its player
 * internals. If extraction throws, we surface a sensible error and the UI falls
 * back to "not available offline".
 */
object YtFetcher {

    private val initialized = AtomicBoolean(false)
    private val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(30, java.util.concurrent.TimeUnit.SECONDS)
            .readTimeout(60, java.util.concurrent.TimeUnit.SECONDS)
            .build()
    }

    private fun ensureInit() {
        if (initialized.compareAndSet(false, true)) {
            NewPipe.init(OkHttpDownloader.create())
        }
    }

    sealed class Result {
        data class Ok(val url: String) : Result()
        data class Failed(val message: String) : Result()
    }

    /** Best audio-only stream URL for a YouTube video ID. */
    suspend fun bestAudioUrl(vid: String): Result = withContext(Dispatchers.IO) {
        ensureInit()
        try {
            val info = StreamInfo.getInfo(ServiceList.YouTube, "https://www.youtube.com/watch?v=$vid")
            val url = info.audioStreams.maxByOrNull { it.bitrate }?.url
            if (url != null) Result.Ok(url)
            else Result.Failed("YouTube returned no audio streams")
        } catch (e: Exception) {
            android.util.Log.e("Ceili.Yt", "bestAudioUrl($vid) failed", e)
            val cause = e.cause?.message
            Result.Failed(e.message ?: cause ?: e::class.java.simpleName)
        }
    }

    /**
     * Download the best audio stream to `dest`. Best-effort:
     * returns true on success.
     */
    suspend fun downloadAudio(vid: String, dest: File): Boolean = withContext(Dispatchers.IO) {
        val url = (bestAudioUrl(vid) as? Result.Ok)?.url ?: return@withContext false
        try {
            val req = Request.Builder().url(url).build()
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful || resp.body == null) return@withContext false
                dest.parentFile?.mkdirs()
                val tmp = File(dest.parentFile, dest.name + ".part")
                tmp.outputStream().use { out -> resp.body!!.byteStream().copyTo(out) }
                tmp.renameTo(dest)
                true
            }
        } catch (e: Exception) {
            false
        }
    }
}
