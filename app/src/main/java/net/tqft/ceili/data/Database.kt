package net.tqft.ceili.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        TrackEntity::class,
        NoteEntity::class,
        SetlistEntry::class,
        HistoryEntry::class,
    ],
    version = 5,
    exportSchema = false,
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun tracks(): TrackDao
    abstract fun notes(): NoteDao
    abstract fun setlist(): SetlistDao
    abstract fun history(): HistoryDao

    companion object {
        fun create(context: Context): AppDatabase =
            Room.databaseBuilder(context, AppDatabase::class.java, "ceili.db")
                .fallbackToDestructiveMigration()
                .build()
    }
}
