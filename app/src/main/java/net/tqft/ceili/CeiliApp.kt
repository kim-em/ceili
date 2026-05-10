package net.tqft.ceili

import android.app.Application
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import net.tqft.ceili.data.AppDatabase
import net.tqft.ceili.data.CsvIngest

class CeiliApp : Application() {
    val db: AppDatabase by lazy { AppDatabase.create(this) }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        scope.launch {
            CsvIngest.ingestIfEmpty(this@CeiliApp, db)
        }
    }
}
