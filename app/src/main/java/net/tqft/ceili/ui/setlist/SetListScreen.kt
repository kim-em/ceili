package net.tqft.ceili.ui.setlist

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.material3.ExperimentalMaterial3Api
import net.tqft.ceili.data.SetSummary
import net.tqft.ceili.data.TrackDao
import net.tqft.ceili.ui.Tricolour

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SetListScreen(
    trackDao: TrackDao,
    onSelectSet: (String) -> Unit,
    onOpenDiscovery: () -> Unit,
    onOpenSetlist: () -> Unit,
) {
    val sets by trackDao.setSummaries().collectAsStateWithLifecycle(emptyList())
    var query by remember { mutableStateOf("") }

    val filtered = remember(sets, query) {
        if (query.isBlank()) sets
        else sets.filter { it.setName.contains(query.trim(), ignoreCase = true) }
    }

    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text("Céilí") },
            actions = {
                TextButton(onClick = onOpenSetlist) { Text("Tonight") }
                TextButton(onClick = onOpenDiscovery) { Text("By Type") }
            }
        )

        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier.fillMaxWidth().padding(12.dp),
            placeholder = { Text("Filter…") },
            leadingIcon = { Icon(Icons.Default.Search, null) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        )

        LazyColumn(Modifier.fillMaxSize()) {
            itemsIndexed(filtered, key = { _, s -> s.setName }) { index, summary ->
                SetRow(summary = summary, stripeIndex = index, onClick = { onSelectSet(summary.setName) })
            }
        }
    }
}

@Composable
private fun SetRow(summary: SetSummary, stripeIndex: Int, onClick: () -> Unit) {
    val bg = when (stripeIndex % 3) {
        0 -> Tricolour.orangeSoft
        1 -> Tricolour.white
        else -> Tricolour.greenSoft
    }
    Surface(onClick = onClick, color = bg) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    summary.setName,
                    fontSize = 22.sp,
                    color = Tricolour.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    "${summary.trackCount} track${if (summary.trackCount == 1) "" else "s"}" +
                        (summary.anyTuneType?.let { " · $it" } ?: ""),
                    fontSize = 13.sp,
                    color = Tricolour.ink.copy(alpha = 0.6f),
                )
            }
        }
        Divider(Modifier.background(Tricolour.ink.copy(alpha = 0.06f)))
    }
}

