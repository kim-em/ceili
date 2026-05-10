package net.tqft.ceili.ui.setdetail

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import net.tqft.ceili.data.AppDatabase
import net.tqft.ceili.data.NoteEntity
import net.tqft.ceili.data.TrackEntity
import net.tqft.ceili.ui.Tricolour
import net.tqft.ceili.util.MusicFiles
import net.tqft.ceili.util.SourceUrls

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SetDetailScreen(
    setName: String,
    db: AppDatabase,
    onBack: () -> Unit,
    onPlayTrack: (TrackEntity) -> Unit,
    onPlayWholeSet: (List<TrackEntity>) -> Unit,
) {
    val context = LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val tracks by db.tracks().tracksForSet(setName).collectAsStateWithLifecycle(emptyList())
    val note by db.notes().observe(setName).collectAsStateWithLifecycle(null)

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(setName, maxLines = 2) },
                navigationIcon = {
                    IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null) }
                },
            )
        }
    ) { padding ->
        LazyColumn(
            Modifier.padding(padding).fillMaxSize().background(Tricolour.white),
            contentPadding = PaddingValues(vertical = 12.dp),
        ) {
            item {
                SourceLinks(tracks = tracks, context = context)
                Spacer(Modifier.height(8.dp))
                if (tracks.size > 1) {
                    Button(
                        onClick = { onPlayWholeSet(tracks) },
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).heightIn(min = 56.dp),
                    ) {
                        Icon(Icons.Default.PlayArrow, null)
                        Spacer(Modifier.width(8.dp))
                        Text("Play whole set (auto-advance)")
                    }
                    Spacer(Modifier.height(12.dp))
                }
            }
            items(tracks, key = { it.vid }) { track ->
                TrackButton(track = track, onClick = { onPlayTrack(track) }, context = context)
            }
            item {
                Spacer(Modifier.height(16.dp))
                NoteCard(note = note, onSave = { body ->
                    val now = System.currentTimeMillis()
                    scope.launch(kotlinx.coroutines.Dispatchers.IO) {
                        if (body.isBlank()) db.notes().delete(setName)
                        else db.notes().upsert(NoteEntity(setName, body.trim(), now))
                    }
                })
            }
        }
    }
}

@Composable
private fun SourceLinks(tracks: List<TrackEntity>, context: Context) {
    val unique = tracks
        .mapNotNull { SourceUrls.urlFor(it.barsSource, it.sourceId)?.let { url -> it.barsSource to url } }
        .distinct()
    if (unique.isEmpty()) return
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        unique.forEach { (src, url) ->
            OutlinedButton(onClick = {
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            }) {
                Icon(Icons.Default.OpenInNew, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(SourceUrls.siteLabel(src))
            }
        }
    }
}

@Composable
private fun TrackButton(track: TrackEntity, onClick: () -> Unit, context: Context) {
    val onDisk = remember(track.vid) {
        MusicFiles.uriFor(context, track.album, track.title) != null
    }
    val barsLine = barsLine(track)
    val figLabel = if (track.figureNum != null) {
        "Figure ${track.figureNum}" + (track.tuneType?.let { " ($it)" } ?: "")
    } else track.title

    Surface(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
        color = if (onDisk) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
        contentColor = if (onDisk) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
        shape = MaterialTheme.shapes.large,
    ) {
        Column(Modifier.fillMaxWidth().padding(20.dp)) {
            Text(figLabel, fontSize = 22.sp)
            Spacer(Modifier.height(4.dp))
            Text(barsLine + (if (!onDisk) " · streams (will save)" else ""), fontSize = 13.sp)
        }
    }
}

private fun barsLine(t: TrackEntity): String {
    val sourceTag = t.barsSource?.let { " · " + when (it) {
        "setdanceteacher" -> "sdt"
        "danceminder"     -> "dm"
        else              -> it
    } } ?: ""
    return when {
        t.totalTrackBars != null -> "${t.totalTrackBars} bars (full track)$sourceTag"
        t.singleRoundBars != null ->
            "${t.singleRoundBars} bars / round" +
                (t.leadInBars?.let { " + $it lead-in" } ?: "") + sourceTag
        else -> "?"
    }
}

@Composable
private fun NoteCard(note: NoteEntity?, onSave: (String) -> Unit) {
    var text by remember(note?.body) { mutableStateOf(note?.body.orEmpty()) }
    Card(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp),
    ) {
        Column(Modifier.padding(16.dp)) {
            Text("Notes", style = MaterialTheme.typography.titleSmall)
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = text,
                onValueChange = { text = it },
                modifier = Modifier.fillMaxWidth().heightIn(min = 96.dp),
                placeholder = { Text("Personal notes for this set…") },
                keyboardOptions = KeyboardOptions.Default,
                minLines = 3,
            )
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
                TextButton(onClick = { onSave(text) }) { Text("Save") }
            }
        }
    }
}

