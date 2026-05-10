package net.tqft.ceili.ui.discovery

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import net.tqft.ceili.data.AppDatabase
import net.tqft.ceili.data.TrackEntity
import net.tqft.ceili.util.MusicFiles

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DiscoveryScreen(
    db: AppDatabase,
    onBack: () -> Unit,
    onPlayTrack: (TrackEntity) -> Unit,
    onOpenSet: (String) -> Unit,
) {
    val context = LocalContext.current
    // Fixed chip order requested by the user; matches our normalization output.
    val tuneTypes = listOf("Jigs", "Reels", "Slides", "Polkas", "Hornpipes", "Marches")
    var selectedType by remember { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf("") }

    val likeQuery = remember(query) { "%${query.trim()}%" }
    val tracks by db.tracks().tracksByTypeAndQuery(selectedType, query.trim(), likeQuery)
        .collectAsStateWithLifecycle(emptyList())

    Scaffold(topBar = {
        TopAppBar(
            title = { Text("By tune type") },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null) }
            },
        )
    }) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            // Toggle row
            Row(
                Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                FilterChip(
                    selected = selectedType == null,
                    onClick = { selectedType = null },
                    label = { Text("All") },
                )
                tuneTypes.forEach { t ->
                    FilterChip(
                        selected = selectedType == t,
                        onClick = { selectedType = if (selectedType == t) null else t },
                        label = { Text(t) },
                    )
                }
            }

            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp),
                placeholder = { Text("Filter by name…") },
                leadingIcon = { Icon(Icons.Default.Search, null) },
                singleLine = true,
            )

            LazyColumn(Modifier.fillMaxSize()) {
                items(tracks, key = { it.vid }) { t ->
                    val onDisk = MusicFiles.uriFor(context, t.album, t.title) != null
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            onClick = { onPlayTrack(t) },
                            modifier = Modifier.weight(1f),
                        ) {
                            Row(
                                Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    bars(t),
                                    modifier = Modifier.widthIn(min = 64.dp),
                                    fontSize = 18.sp,
                                )
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    val figLabel = if (t.figureNum != null)
                                        "${t.setNameDerived} — Fig ${t.figureNum}" else t.title
                                    Text(figLabel, fontSize = 16.sp)
                                    Text(
                                        (t.tuneType ?: "?") +
                                            (if (!onDisk) " · streams" else ""),
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                        }
                        IconButton(
                            onClick = { onOpenSet(t.setNameDerived) },
                            modifier = Modifier.size(56.dp),
                        ) {
                            Icon(
                                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                                contentDescription = "Open set",
                            )
                        }
                    }
                    Divider()
                }
            }
        }
    }
}

private fun bars(t: TrackEntity): String =
    t.totalTrackBars?.toString()
        ?: t.singleRoundBars?.let { "${it}r" }   // r = per-round, sdt totals untagged
        ?: "?"
