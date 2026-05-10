package net.tqft.ceili.ui.setlist

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import net.tqft.ceili.data.AppDatabase
import net.tqft.ceili.data.SetlistEntry
import net.tqft.ceili.ui.Tricolour

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TonightScreen(
    db: AppDatabase,
    onBack: () -> Unit,
    onSelectSet: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val entries by db.setlist().all().collectAsStateWithLifecycle(emptyList())

    Scaffold(topBar = {
        TopAppBar(
            title = { Text("Tonight's setlist") },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null) }
            },
            actions = {
                if (entries.isNotEmpty()) {
                    TextButton(onClick = {
                        scope.launch(Dispatchers.IO) { db.setlist().clear() }
                    }) { Text("Clear") }
                }
            },
        )
    }) { padding ->
        if (entries.isEmpty()) {
            Box(
                Modifier.padding(padding).fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    "Add sets from the main list — long-press a set to add.",
                    color = Tricolour.ink.copy(alpha = 0.6f),
                )
            }
        } else {
            LazyColumn(Modifier.padding(padding).fillMaxSize()) {
                items(entries, key = { it.id }) { e ->
                    SetlistRow(
                        entry = e,
                        onClick = { onSelectSet(e.setName) },
                        onDelete = {
                            scope.launch(Dispatchers.IO) { db.setlist().delete(e.id) }
                        },
                    )
                    Divider()
                }
            }
        }
    }
}

@Composable
private fun SetlistRow(entry: SetlistEntry, onClick: () -> Unit, onDelete: () -> Unit) {
    Surface(onClick = onClick) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("${entry.position + 1}.", fontSize = 16.sp, modifier = Modifier.widthIn(min = 32.dp))
            Spacer(Modifier.width(8.dp))
            Text(entry.setName, fontSize = 20.sp, modifier = Modifier.weight(1f))
            IconButton(onClick = onDelete) { Icon(Icons.Default.Delete, contentDescription = "Remove") }
        }
    }
}
