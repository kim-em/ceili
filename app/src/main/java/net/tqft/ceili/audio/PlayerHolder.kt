package net.tqft.ceili.audio

import android.content.ComponentName
import android.content.Context
import android.util.Log
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

private const val TAG = "Ceili.Player"

/** Connects to PlaybackService via MediaController; holds a singleton across recompositions. */
object PlayerHolder {
    private var future: ListenableFuture<MediaController>? = null
    private val _controller = MutableStateFlow<MediaController?>(null)
    val controller: StateFlow<MediaController?> = _controller

    fun ensureBound(context: Context) {
        if (future != null) {
            Log.d(TAG, "ensureBound: already bound, controller=${_controller.value}")
            return
        }
        Log.d(TAG, "ensureBound: building MediaController…")
        val token = SessionToken(context.applicationContext, ComponentName(context, PlaybackService::class.java))
        val f = MediaController.Builder(context.applicationContext, token).buildAsync()
        future = f
        f.addListener({
            try {
                val c = f.get()
                _controller.value = c
                Log.d(TAG, "MediaController bound: $c")
                c.addListener(object : Player.Listener {
                    override fun onPlayerError(error: PlaybackException) {
                        Log.e(TAG, "onPlayerError: ${error.errorCodeName} / ${error.message}", error)
                    }
                    override fun onPlaybackStateChanged(state: Int) {
                        Log.d(TAG, "playback state -> $state")
                    }
                    override fun onIsPlayingChanged(isPlaying: Boolean) {
                        Log.d(TAG, "isPlaying -> $isPlaying")
                    }
                })
            } catch (t: Throwable) {
                Log.e(TAG, "MediaController bind failed", t)
            }
        }, MoreExecutors.directExecutor())
    }

    fun release() {
        future?.let { MediaController.releaseFuture(it) }
        future = null
        _controller.value = null
    }

    fun playUri(uri: android.net.Uri, title: String?) {
        val c = _controller.value
        Log.d(TAG, "playUri: uri=$uri title=$title controller=$c")
        if (c == null) {
            Log.w(TAG, "playUri called with no controller bound yet — dropping request")
            return
        }
        val item = MediaItem.Builder()
            .setUri(uri)
            .setMediaMetadata(
                androidx.media3.common.MediaMetadata.Builder()
                    .setTitle(title)
                    .build()
            )
            .build()
        try {
            c.setMediaItem(item)
            c.prepare()
            c.play()
            Log.d(TAG, "playUri: dispatched to controller")
        } catch (t: Throwable) {
            Log.e(TAG, "playUri: dispatch failed", t)
        }
    }

    fun playUris(uris: List<android.net.Uri>, titles: List<String?>) {
        val c = _controller.value ?: return
        val items = uris.zip(titles).map { (u, t) ->
            MediaItem.Builder()
                .setUri(u)
                .setMediaMetadata(androidx.media3.common.MediaMetadata.Builder().setTitle(t).build())
                .build()
        }
        c.setMediaItems(items)
        c.prepare()
        c.play()
    }

    private var gapListener: androidx.media3.common.Player.Listener? = null

    /**
     * Play a sequence one item at a time with a fixed pause between each.
     * Re-entry safe: removes any prior auto-advance listener first.
     */
    fun playUrisWithGap(uris: List<android.net.Uri>, titles: List<String?>, gapMs: Long) {
        val c = _controller.value ?: return
        if (uris.isEmpty()) return

        // Single-item playback; we manage the queue ourselves.
        var index = 0
        val items = uris.zip(titles).map { (u, t) ->
            MediaItem.Builder()
                .setUri(u)
                .setMediaMetadata(androidx.media3.common.MediaMetadata.Builder().setTitle(t).build())
                .build()
        }
        gapListener?.let { c.removeListener(it) }
        val listener = object : androidx.media3.common.Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state != androidx.media3.common.Player.STATE_ENDED) return
                val next = index + 1
                if (next >= items.size) return
                index = next
                android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                    val c2 = _controller.value ?: return@postDelayed
                    c2.setMediaItem(items[index])
                    c2.prepare()
                    c2.play()
                }, gapMs)
            }
        }
        c.addListener(listener)
        gapListener = listener

        c.setMediaItem(items[0])
        c.prepare()
        c.play()
    }

    fun setSpeed(speed: Float) {
        val c = _controller.value ?: return
        c.playbackParameters = PlaybackParameters(speed, 1.0f)
    }

    fun togglePlayPause() {
        val c = _controller.value ?: return
        if (c.isPlaying) c.pause() else c.play()
    }

    fun stop() {
        val c = _controller.value ?: return
        c.stop()
        c.clearMediaItems()
        gapListener?.let { c.removeListener(it) }
        gapListener = null
    }
}
