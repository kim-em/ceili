package net.tqft.ceili.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "tracks")
data class TrackEntity(
    @PrimaryKey val vid: String,
    val vol: Int,
    val album: String,
    val title: String,
    /** Set name as it appears in the matched source, if any. */
    val setNameMatched: String?,
    /** Set name derived for the UI (matched name OR parsed from title OR title for standalone). */
    val setNameDerived: String,
    val figureNum: Int?,           // null for standalone tracks
    val figureNameMatched: String?,
    val tuneType: String?,         // Reels / Jigs / Polkas / Slides / Hornpipes / etc.
    val totalTrackBars: Int?,      // sdt: full track length
    val singleRoundBars: Int?,     // dm: one round of one figure
    val leadInBars: Int?,          // dm: extra lead-in
    val barsSource: String?,       // setdanceteacher / danceminder / null
    val sourceId: String?,         // slug or filename in that source
    /** Track index in the album (1-based), used for ordering and filenames. */
    val albumIndex: Int,
    /** Filename portion (without extension), e.g. "01 - The Walls of Limerick (Reels)". */
    val filenameStem: String,
)

@Entity(tableName = "notes")
data class NoteEntity(
    @PrimaryKey val setName: String,
    val body: String,
    val updatedAt: Long,
)

@Entity(tableName = "setlist")
data class SetlistEntry(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val setName: String,
    val position: Int,
)

@Entity(tableName = "history")
data class HistoryEntry(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val vid: String,
    val playedAt: Long,
)
