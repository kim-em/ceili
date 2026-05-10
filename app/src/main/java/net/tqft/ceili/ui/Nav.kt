package net.tqft.ceili.ui

import android.net.Uri

object Routes {
    const val SETS = "sets"
    const val DISCOVERY = "discovery"
    const val SETLIST = "setlist"
    const val SET_DETAIL = "set/{setName}"
    fun setDetail(setName: String): String = "set/${Uri.encode(setName)}"
}
