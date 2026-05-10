package net.tqft.ceili.data

import android.content.Context
import java.io.BufferedReader

/**
 * Reads tracks.csv from app assets on first launch and writes to Room.
 * CSV columns:
 *   vid,vol,album,title,set_name_matched,figure_num,figure_name_matched,
 *   tune_type,total_track_bars,single_round_bars,lead_in_bars,bars_source,source_id
 */
object CsvIngest {

    suspend fun ingestIfEmpty(context: Context, db: AppDatabase) {
        if (db.tracks().count() > 0) return
        val rows = parseAsset(context, "tracks.csv")
        // Number tracks within each volume (1-based) by stable order in the CSV.
        val byVol = rows.groupBy { it.vol }
        val withIndex = mutableListOf<TrackEntity>()
        for ((_, list) in byVol) {
            list.forEachIndexed { i, r -> withIndex += r.toEntity(albumIndex = i + 1) }
        }
        db.tracks().insertAll(withIndex)
    }

    /**
     * Canonicalize tune-type labels into one of the six recognized families.
     * Anything else (Flings, Quadrilles, Waltz, …) returns null so it's dropped
     * from filter chips. Substring-based to catch "Single Reel", "Slides/Polkas",
     * the "Honrpipes" typo, etc. Order matters: more-specific terms first.
     */
    fun normalizeTuneType(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        val s = raw.lowercase()
        return when {
            "jig" in s -> "Jigs"
            "slide" in s -> "Slides"
            "reel" in s -> "Reels"
            "polka" in s -> "Polkas"
            "hornpipe" in s || "honrpipe" in s -> "Hornpipes"
            "march" in s -> "Marches"
            else -> null
        }
    }

    private data class RawRow(
        val vid: String,
        val vol: Int,
        val album: String,
        val title: String,
        val setNameMatched: String?,
        val figureNum: Int?,
        val figureNameMatched: String?,
        val tuneType: String?,
        val totalTrackBars: Int?,
        val singleRoundBars: Int?,
        val leadInBars: Int?,
        val barsSource: String?,
        val sourceId: String?,
    ) {
        fun toEntity(albumIndex: Int): TrackEntity {
            // Display Matt Cunningham's own labeling (from the track title), stripped
            // of a leading "The ". Matched-source name only used for source links.
            val derivedSet = deriveSetFromTitle(title)
                .ifBlank { setNameMatched?.takeIf { it.isNotBlank() } ?: title }
                .removePrefix("The ")
            return TrackEntity(
                vid = vid,
                vol = vol,
                album = album,
                title = title,
                setNameMatched = setNameMatched?.takeIf { it.isNotBlank() },
                setNameDerived = derivedSet,
                figureNum = figureNum,
                figureNameMatched = figureNameMatched?.takeIf { it.isNotBlank() },
                tuneType = normalizeTuneType(tuneType),
                totalTrackBars = totalTrackBars,
                singleRoundBars = singleRoundBars,
                leadInBars = leadInBars,
                barsSource = barsSource?.takeIf { it.isNotBlank() },
                sourceId = sourceId?.takeIf { it.isNotBlank() },
                albumIndex = albumIndex,
                filenameStem = "%02d - %s".format(albumIndex, title),
            )
        }
    }

    /**
     * "The Glencorrib Set - 1st Figure (Jigs)" -> "The Glencorrib Set"
     * Standalone titles fall through unchanged.
     */
    private val FIG_RE = Regex("""^(.+?)\s*[-–]\s*(?:Alternative\s+)?(?:\d+\w{0,2}|First|Second|Third|Fourth|Fifth|Sixth)\s+Figure\b.*$""", RegexOption.IGNORE_CASE)

    private fun deriveSetFromTitle(title: String): String =
        FIG_RE.matchEntire(title)?.groupValues?.get(1)?.trim() ?: title

    private fun parseAsset(context: Context, name: String): List<RawRow> {
        context.assets.open(name).bufferedReader().use { reader ->
            return parseCsv(reader)
        }
    }

    private fun parseCsv(reader: BufferedReader): List<RawRow> {
        val out = mutableListOf<RawRow>()
        val all = reader.readText()
        val records = splitCsv(all)
        if (records.isEmpty()) return out
        val header = records[0].mapIndexed { i, name -> name to i }.toMap()
        fun idx(col: String) = header[col] ?: -1
        val cVid = idx("vid")
        val cVol = idx("vol")
        val cAlbum = idx("album")
        val cTitle = idx("title")
        val cSetMatched = idx("set_name_matched")
        val cFigNum = idx("figure_num")
        val cFigName = idx("figure_name_matched")
        val cType = idx("tune_type")
        val cTotal = idx("total_track_bars")
        val cSingle = idx("single_round_bars")
        val cLead = idx("lead_in_bars")
        val cSrc = idx("bars_source")
        val cSrcId = idx("source_id")

        for (r in records.drop(1)) {
            if (r.size < header.size || r.all { it.isBlank() }) continue
            out += RawRow(
                vid = r.getOrNull(cVid).orEmpty(),
                vol = r.getOrNull(cVol)?.toIntOrNull() ?: 0,
                album = r.getOrNull(cAlbum).orEmpty(),
                title = r.getOrNull(cTitle).orEmpty(),
                setNameMatched = r.getOrNull(cSetMatched),
                figureNum = r.getOrNull(cFigNum)?.toIntOrNull(),
                figureNameMatched = r.getOrNull(cFigName),
                tuneType = r.getOrNull(cType),
                totalTrackBars = r.getOrNull(cTotal)?.toIntOrNull(),
                singleRoundBars = r.getOrNull(cSingle)?.toIntOrNull(),
                leadInBars = r.getOrNull(cLead)?.toIntOrNull(),
                barsSource = r.getOrNull(cSrc),
                sourceId = r.getOrNull(cSrcId),
            )
        }
        return out
    }

    /** Minimal RFC4180-ish CSV parser: handles quoted fields with commas + escaped quotes. */
    private fun splitCsv(text: String): List<List<String>> {
        val rows = mutableListOf<List<String>>()
        val row = mutableListOf<String>()
        val sb = StringBuilder()
        var inQuotes = false
        var i = 0
        while (i < text.length) {
            val c = text[i]
            when {
                inQuotes && c == '"' && i + 1 < text.length && text[i + 1] == '"' -> {
                    sb.append('"'); i += 2; continue
                }
                c == '"' -> {
                    inQuotes = !inQuotes; i++; continue
                }
                !inQuotes && c == ',' -> {
                    row += sb.toString(); sb.clear(); i++; continue
                }
                !inQuotes && (c == '\n' || c == '\r') -> {
                    row += sb.toString(); sb.clear()
                    if (row.any { it.isNotEmpty() }) rows += row.toList()
                    row.clear()
                    if (c == '\r' && i + 1 < text.length && text[i + 1] == '\n') i++
                    i++; continue
                }
                else -> { sb.append(c); i++ }
            }
        }
        if (sb.isNotEmpty() || row.isNotEmpty()) {
            row += sb.toString()
            if (row.any { it.isNotEmpty() }) rows += row.toList()
        }
        return rows
    }
}
