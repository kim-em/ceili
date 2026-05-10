package net.tqft.ceili.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.media3.common.Player
import net.tqft.ceili.audio.PlayerHolder

/**
 * Persistent player bar shown at the bottom of every screen while audio is
 * loaded. Shows current track + play/pause + stop. Hidden when nothing's loaded.
 */
@Composable
fun MiniPlayerBar(modifier: Modifier = Modifier) {
    val controller by PlayerHolder.controller.collectAsState()
    val c = controller ?: return

    // Track current title + isPlaying via a Player.Listener.
    var title by remember { mutableStateOf<String?>(c.mediaMetadata.title?.toString()) }
    var isPlaying by remember { mutableStateOf(c.isPlaying) }
    var hasItem by remember { mutableStateOf(c.mediaItemCount > 0) }
    var speed by remember { mutableStateOf(c.playbackParameters.speed) }

    DisposableEffect(c) {
        val listener = object : Player.Listener {
            override fun onMediaMetadataChanged(metadata: androidx.media3.common.MediaMetadata) {
                title = metadata.title?.toString()
            }
            override fun onIsPlayingChanged(playing: Boolean) { isPlaying = playing }
            override fun onMediaItemTransition(item: androidx.media3.common.MediaItem?, reason: Int) {
                title = item?.mediaMetadata?.title?.toString()
                hasItem = c.mediaItemCount > 0
            }
            override fun onTimelineChanged(timeline: androidx.media3.common.Timeline, reason: Int) {
                hasItem = c.mediaItemCount > 0
            }
            override fun onPlaybackParametersChanged(params: androidx.media3.common.PlaybackParameters) {
                speed = params.speed
            }
        }
        c.addListener(listener)
        onDispose { c.removeListener(listener) }
    }

    if (!hasItem) return

    Surface(
        modifier = modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.primary,
        contentColor = MaterialTheme.colorScheme.onPrimary,
        tonalElevation = 8.dp,
    ) {
        Column {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    title ?: "Playing…",
                    fontSize = 15.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = { PlayerHolder.togglePlayPause() }) {
                    Icon(
                        if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = if (isPlaying) "Pause" else "Play",
                    )
                }
                IconButton(onClick = { PlayerHolder.stop() }) {
                    Icon(Icons.Default.Stop, contentDescription = "Stop")
                }
            }
            // Tempo slider (pitch-preserving)
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 12.dp).padding(bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Tempo: ${"%.2f".format(speed)}×", fontSize = 12.sp, modifier = Modifier.widthIn(min = 96.dp))
                Slider(
                    value = speed.coerceIn(0.85f, 1.15f),
                    onValueChange = { v -> PlayerHolder.setSpeed(v) },
                    valueRange = 0.85f..1.15f,
                    steps = 29,   // 0.01 increments
                    modifier = Modifier.weight(1f),
                    colors = SliderDefaults.colors(
                        thumbColor = Tricolour.orange,
                        activeTrackColor = Tricolour.orange,
                        inactiveTrackColor = Tricolour.orangeSoft,
                    ),
                )
                TextButton(onClick = { PlayerHolder.setSpeed(1.0f) }) { Text("1×") }
            }
        }
    }
}
