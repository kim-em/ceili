package net.tqft.ceili.util

/** Build the URL for the source page that documents a track's figure choreography. */
object SourceUrls {
    fun urlFor(barsSource: String?, sourceId: String?): String? {
        if (sourceId.isNullOrBlank()) return null
        return when (barsSource) {
            "setdanceteacher" -> "https://setdanceteacher.ie/$sourceId"
            "danceminder"     -> "https://danceminder.com/dance/show/$sourceId"
            else              -> null
        }
    }

    fun siteLabel(barsSource: String?): String = when (barsSource) {
        "setdanceteacher" -> "setdanceteacher.ie"
        "danceminder"     -> "danceminder.com"
        else              -> "source"
    }
}
