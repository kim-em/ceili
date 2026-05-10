package net.tqft.ceili

import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.lifecycleScope
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import net.tqft.ceili.audio.PlayerHolder
import net.tqft.ceili.audio.YtFetcher
import net.tqft.ceili.data.HistoryEntry
import net.tqft.ceili.data.TrackEntity
import net.tqft.ceili.ui.CeiliTheme
import net.tqft.ceili.ui.MiniPlayerBar
import net.tqft.ceili.ui.Routes
import net.tqft.ceili.ui.discovery.DiscoveryScreen
import net.tqft.ceili.ui.setdetail.SetDetailScreen
import net.tqft.ceili.ui.setlist.SetListScreen
import net.tqft.ceili.ui.setlist.TonightScreen
import net.tqft.ceili.util.MusicFiles
import net.tqft.ceili.util.isOnline

class MainActivity : ComponentActivity() {

    private val mediaPermLauncher = registerForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
    ) { /* permission result reflected on the next composition */ }

    private fun requestAudioPermissionIfNeeded() {
        val perm = if (android.os.Build.VERSION.SDK_INT >= 33)
            android.Manifest.permission.READ_MEDIA_AUDIO
        else
            android.Manifest.permission.READ_EXTERNAL_STORAGE
        if (androidx.core.content.ContextCompat.checkSelfPermission(this, perm)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            mediaPermLauncher.launch(perm)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as CeiliApp
        val db = app.db
        requestAudioPermissionIfNeeded()

        // Debug: --es test_path <absolute path> tries to play that file directly.
        intent?.getStringExtra("test_path")?.let { path ->
            val f = java.io.File(path)
            android.util.Log.i("Ceili", "test_path=$path exists=${f.exists()} canRead=${f.canRead()} length=${if (f.exists()) f.length() else -1}")
            lifecycleScope.launch(Dispatchers.IO) {
                var tries = 0
                while (PlayerHolder.controller.value == null && tries < 50) {
                    kotlinx.coroutines.delay(100); tries++
                }
                runOnUiThread { PlayerHolder.playUri(Uri.fromFile(f), f.name) }
            }
        }

        // Debug: launch with `--es test_vid <vid>` to play a specific track at startup,
        // bypassing the UI. Useful for `adb`-driven playtests.
        intent?.getStringExtra("test_vid")?.let { vid ->
            lifecycleScope.launch(Dispatchers.IO) {
                // Wait briefly for the controller to bind.
                var tries = 0
                while (PlayerHolder.controller.value == null && tries < 50) {
                    kotlinx.coroutines.delay(100); tries++
                }
                val track = db.tracks().getByVid(vid)
                runOnUiThread {
                    if (track == null) {
                        android.util.Log.e("Ceili", "test_vid $vid: not in DB")
                    } else {
                        android.util.Log.i("Ceili", "test_vid: playing ${track.title}")
                        playSingle(track)
                    }
                }
            }
        }

        setContent {
            CeiliTheme {
                LaunchedEffect(Unit) { PlayerHolder.ensureBound(this@MainActivity) }
                val nav = rememberNavController()
                Column(Modifier.fillMaxSize()) {
                  Box(Modifier.weight(1f)) {
                NavHost(navController = nav, startDestination = Routes.SETS) {
                    composable(Routes.SETS) {
                        SetListScreen(
                            trackDao = db.tracks(),
                            onSelectSet = { nav.navigate(Routes.setDetail(it)) },
                            onOpenDiscovery = { nav.navigate(Routes.DISCOVERY) },
                            onOpenSetlist = { nav.navigate(Routes.SETLIST) },
                        )
                    }
                    composable(Routes.DISCOVERY) {
                        DiscoveryScreen(
                            db = db,
                            onBack = { nav.popBackStack() },
                            onPlayTrack = { playSingle(it) },
                            onOpenSet = { nav.navigate(Routes.setDetail(it)) },
                        )
                    }
                    composable(Routes.SETLIST) {
                        TonightScreen(
                            db = db,
                            onBack = { nav.popBackStack() },
                            onSelectSet = { nav.navigate(Routes.setDetail(it)) },
                        )
                    }
                    composable(
                        route = Routes.SET_DETAIL,
                        arguments = listOf(navArgument("setName") { type = NavType.StringType }),
                    ) { backStack ->
                        val raw = backStack.arguments?.getString("setName").orEmpty()
                        val name = Uri.decode(raw)
                        SetDetailScreen(
                            setName = name,
                            db = db,
                            onBack = { nav.popBackStack() },
                            onPlayTrack = { playSingle(it) },
                            onPlayWholeSet = { playSet(it) },
                        )
                    }
                }
                  }
                  MiniPlayerBar()
                }
            }
        }
    }

    private fun playSingle(track: TrackEntity) {
        lifecycleScope.launch(Dispatchers.IO) {
            var mediaUri = MusicFiles.uriFor(this@MainActivity, track.album, track.title)
            if (mediaUri == null) {
                // Show immediate feedback before the scan + (potentially) NewPipe extraction.
                runOnUiThread {
                    android.widget.Toast.makeText(this@MainActivity,
                        "Loading ${track.title}…",
                        android.widget.Toast.LENGTH_SHORT).show()
                }
                mediaUri = MusicFiles.scanCandidatesForTrack(this@MainActivity, track.album, track.title)
            }
            if (mediaUri != null) {
                runOnUiThread {
                    PlayerHolder.playUri(mediaUri, track.title)
                    recordHistory(track)
                }
                return@launch
            }
            if (!isOnline()) {
                runOnUiThread {
                    android.widget.Toast.makeText(this@MainActivity,
                        "Offline — track not on disk",
                        android.widget.Toast.LENGTH_SHORT).show()
                }
                return@launch
            }
            // Stream + save to disk in the background.
            val result = YtFetcher.bestAudioUrl(track.vid)
            when (result) {
                is YtFetcher.Result.Ok -> {
                    runOnUiThread {
                        PlayerHolder.playUri(Uri.parse(result.url), track.title)
                        recordHistory(track)
                    }
                    val dest = MusicFiles.targetFor(this@MainActivity, track.album, track.filenameStem)
                    if (!dest.exists()) YtFetcher.downloadAudio(track.vid, dest)
                }
                is YtFetcher.Result.Failed -> {
                    runOnUiThread {
                        android.widget.Toast.makeText(this@MainActivity,
                            "Stream failed: ${result.message}",
                            android.widget.Toast.LENGTH_LONG).show()
                    }
                }
            }
        }
    }

    private fun playSet(tracks: List<TrackEntity>) {
        // Auto-advance only plays already-downloaded tracks (so the gap timing
        // is predictable). Missing tracks are skipped with a toast.
        val playable = tracks.mapNotNull { t ->
            MusicFiles.uriFor(this, t.album, t.title)?.let { uri -> uri to t.title }
        }
        if (playable.isEmpty()) {
            android.widget.Toast.makeText(this, "No tracks downloaded for this set yet", android.widget.Toast.LENGTH_SHORT).show()
            return
        }
        if (playable.size < tracks.size) {
            android.widget.Toast.makeText(this,
                "${tracks.size - playable.size} of ${tracks.size} tracks not downloaded — skipping",
                android.widget.Toast.LENGTH_SHORT).show()
        }
        PlayerHolder.playUrisWithGap(playable.map { it.first }, playable.map { it.second }, gapMs = 10_000)
        recordHistory(tracks.first())
    }

    private fun recordHistory(track: TrackEntity) {
        val app = application as CeiliApp
        lifecycleScope.launch(Dispatchers.IO) {
            app.db.history().add(HistoryEntry(vid = track.vid, playedAt = System.currentTimeMillis()))
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        // Don't release controller here — leave it running so playback survives screen rotation.
    }
}
