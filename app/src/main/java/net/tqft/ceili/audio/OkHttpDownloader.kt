package net.tqft.ceili.audio

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.schabi.newpipe.extractor.downloader.Downloader
import org.schabi.newpipe.extractor.downloader.Request as NPRequest
import org.schabi.newpipe.extractor.downloader.Response as NPResponse
import java.util.concurrent.TimeUnit

/** Adapter so NewPipeExtractor can perform HTTP requests via OkHttp. */
class OkHttpDownloader private constructor(private val client: OkHttpClient) : Downloader() {

    override fun execute(request: NPRequest): NPResponse {
        val builder = Request.Builder().url(request.url())
        for ((k, list) in request.headers()) for (v in list) builder.header(k, v)
        val body = request.dataToSend()?.toRequestBody()
        when (request.httpMethod()) {
            "GET"    -> builder.get()
            "HEAD"   -> builder.head()
            "POST"   -> builder.post(body ?: ByteArray(0).toRequestBody())
            "PUT"    -> builder.put(body ?: ByteArray(0).toRequestBody())
            "DELETE" -> if (body != null) builder.delete(body) else builder.delete()
            else     -> builder.method(request.httpMethod(), body)
        }
        client.newCall(builder.build()).execute().use { resp ->
            val bodyText = resp.body?.string().orEmpty()
            return NPResponse(resp.code, resp.message, resp.headers.toMultimap(), bodyText, resp.request.url.toString())
        }
    }

    companion object {
        fun create(): OkHttpDownloader {
            val client = OkHttpClient.Builder()
                .connectTimeout(30, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .build()
            return OkHttpDownloader(client)
        }
    }
}
