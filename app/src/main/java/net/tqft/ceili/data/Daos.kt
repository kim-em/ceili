package net.tqft.ceili.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

/** Lightweight summary for the set list. */
data class SetSummary(
    val setName: String,
    val trackCount: Int,
    val anyTuneType: String?,
)

@Dao
interface TrackDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(tracks: List<TrackEntity>)

    @Query("SELECT COUNT(*) FROM tracks")
    suspend fun count(): Int

    /**
     * Sets shown to the user — only those where at least one track has been
     * matched to a calling-instructions source (setdanceteacher / danceminder).
     */
    @Query("""
        SELECT setNameDerived AS setName,
               COUNT(*) AS trackCount,
               MAX(tuneType) AS anyTuneType
        FROM tracks
        WHERE setNameDerived IN (
            SELECT DISTINCT setNameDerived FROM tracks
            WHERE barsSource IS NOT NULL AND barsSource != ''
        )
        GROUP BY setNameDerived
        ORDER BY setNameDerived COLLATE NOCASE
    """)
    fun setSummaries(): Flow<List<SetSummary>>

    @Query("""
        SELECT * FROM tracks
        WHERE setNameDerived = :setName
        ORDER BY COALESCE(figureNum, 0), albumIndex
    """)
    fun tracksForSet(setName: String): Flow<List<TrackEntity>>

    /** Discovery view — only tracks with calling instructions (and a known bar count). */
    @Query("""
        SELECT * FROM tracks
        WHERE barsSource IS NOT NULL AND barsSource != ''
          AND (:tuneType IS NULL OR tuneType = :tuneType)
          AND (:query = '' OR setNameDerived LIKE :likeQuery OR title LIKE :likeQuery)
        ORDER BY COALESCE(totalTrackBars, singleRoundBars, 999999), setNameDerived
    """)
    fun tracksByTypeAndQuery(tuneType: String?, query: String, likeQuery: String): Flow<List<TrackEntity>>

    @Query("SELECT DISTINCT tuneType FROM tracks WHERE tuneType IS NOT NULL AND tuneType != '' ORDER BY tuneType")
    fun distinctTuneTypes(): Flow<List<String>>

    @Query("SELECT * FROM tracks WHERE vid = :vid LIMIT 1")
    suspend fun getByVid(vid: String): TrackEntity?

    @Query("SELECT * FROM tracks")
    suspend fun allForScan(): List<TrackEntity>
}

@Dao
interface NoteDao {
    @Query("SELECT * FROM notes WHERE setName = :setName LIMIT 1")
    fun observe(setName: String): Flow<NoteEntity?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(note: NoteEntity)

    @Query("DELETE FROM notes WHERE setName = :setName")
    suspend fun delete(setName: String)
}

@Dao
interface SetlistDao {
    @Query("SELECT * FROM setlist ORDER BY position")
    fun all(): Flow<List<SetlistEntry>>

    @Insert
    suspend fun add(entry: SetlistEntry): Long

    @Update
    suspend fun update(entry: SetlistEntry)

    @Query("DELETE FROM setlist WHERE id = :id")
    suspend fun delete(id: Long)

    @Query("DELETE FROM setlist")
    suspend fun clear()

    @Query("SELECT COUNT(*) FROM setlist")
    suspend fun size(): Int
}

@Dao
interface HistoryDao {
    @Insert
    suspend fun add(entry: HistoryEntry)

    @Query("SELECT * FROM history ORDER BY playedAt DESC LIMIT :limit")
    fun recent(limit: Int = 200): Flow<List<HistoryEntry>>

    @Query("DELETE FROM history WHERE playedAt < :before")
    suspend fun trim(before: Long)
}
