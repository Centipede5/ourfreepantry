package com.pikerush.freefoodnearme.litertlm

import android.util.Base64
import android.util.Log
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.bridge.Arguments
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.LogSeverity
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

class LiteRTLMModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {
  private val executor = Executors.newSingleThreadExecutor()
  private val timeoutExecutor = Executors.newSingleThreadScheduledExecutor()
  private val engineLock = Any()
  private var engine: Engine? = null
  private var loadedModelPath: String? = null
  private val streamLock = Any()
  private val activeStreams = mutableMapOf<String, com.google.ai.edge.litertlm.Conversation>()

  override fun getName(): String = NAME

  @ReactMethod
  fun loadModel(options: ReadableMap, promise: Promise) {
    executor.execute {
      try {
        ensureModelLoaded(options)
        promise.resolve(null)
      } catch (throwable: Throwable) {
        promise.reject("LITERT_LM_LOAD_FAILED", throwable.message, throwable)
      }
    }
  }

  @ReactMethod
  fun chat(request: ReadableMap, promise: Promise) {
    executor.execute {
      try {
        ensureModelLoaded(request)
        val activeEngine = synchronized(engineLock) {
          engine ?: throw IllegalStateException("LiteRT-LM engine is not loaded.")
        }
        val prompt = getString(request, "prompt")
          ?: throw IllegalArgumentException("LiteRT-LM chat request is missing prompt.")

        val conversation = activeEngine.createConversation(createConversationConfig(request))
        val response = try {
          val contents = buildContents(request, prompt)
          val message = if (contents == null) {
            conversation.sendMessage(prompt, emptyMap())
          } else {
            conversation.sendMessage(contents, emptyMap())
          }
          message.contents.contents
            .filterIsInstance<Content.Text>()
            .joinToString(separator = "") { it.text }
            .ifBlank { message.toString() }
        } finally {
          conversation.close()
        }

        promise.resolve(response)
      } catch (throwable: Throwable) {
        promise.reject("LITERT_LM_CHAT_FAILED", throwable.message, throwable)
      }
    }
  }

  @ReactMethod
  fun chatStream(request: ReadableMap, promise: Promise) {
    val requestId = getString(request, "requestId") ?: System.nanoTime().toString()
    executor.execute {
      try {
        ensureModelLoaded(request)
        val activeEngine = synchronized(engineLock) {
          engine ?: throw IllegalStateException("LiteRT-LM engine is not loaded.")
        }
        val prompt = getString(request, "prompt")
          ?: throw IllegalArgumentException("LiteRT-LM chatStream request is missing prompt.")
        val maxStreamChars = getInt(request, "maxStreamChars") ?: 1800
        val maxStreamMs = getInt(request, "maxStreamMs") ?: 35000

        val conversation = activeEngine.createConversation(createConversationConfig(request))
        synchronized(streamLock) {
          activeStreams[requestId]?.close()
          activeStreams[requestId] = conversation
        }
        Log.d("LiteRTLMStream", "start requestId=$requestId maxStreamMs=$maxStreamMs maxStreamChars=$maxStreamChars")

        val startedAt = System.currentTimeMillis()
        val contents = buildContents(request, prompt)
        val emittedChars = AtomicInteger(0)
        val doneEmitted = AtomicBoolean(false)
        fun finishStream(reason: String) {
          if (!doneEmitted.compareAndSet(false, true)) return
          val elapsed = System.currentTimeMillis() - startedAt
          Log.d("LiteRTLMStream", "done requestId=$requestId reason=$reason elapsedMs=$elapsed chars=${emittedChars.get()}")
          emitStreamEvent(
            Arguments.createMap().apply {
              putString("requestId", requestId)
              putString("type", "done")
              putDouble("elapsedMs", elapsed.toDouble())
            }
          )
          synchronized(streamLock) {
            activeStreams.remove(requestId)
          }
          executor.execute {
            try {
              conversation.cancelProcess()
            } catch (_: Throwable) {
              // The stream may already be ending.
            }
            try {
              conversation.close()
            } catch (_: Throwable) {
              // The stream may already be closed.
            }
          }
        }

        timeoutExecutor.schedule({
          Log.d("LiteRTLMStream", "watchdog requestId=$requestId doneEmitted=${doneEmitted.get()}")
          finishStream("timeout")
        }, maxStreamMs.toLong(), TimeUnit.MILLISECONDS)

        val callback = object : MessageCallback {
          override fun onMessage(message: Message) {
            if (doneEmitted.get()) return
            val text = messageText(message)
            if (text.isNotBlank()) {
              val chars = emittedChars.addAndGet(text.length)
              Log.d("LiteRTLMStream", "chunk requestId=$requestId len=${text.length} elapsedMs=${System.currentTimeMillis() - startedAt}")
              emitStreamEvent(
                Arguments.createMap().apply {
                  putString("requestId", requestId)
                  putString("type", "chunk")
                  putString("text", text)
                  putDouble("elapsedMs", (System.currentTimeMillis() - startedAt).toDouble())
                }
              )
              val elapsed = System.currentTimeMillis() - startedAt
              if (chars >= maxStreamChars || elapsed >= maxStreamMs) {
                finishStream("limit")
              }
            }
          }

          override fun onDone() {
            if (!doneEmitted.compareAndSet(false, true)) return
            val elapsed = System.currentTimeMillis() - startedAt
            Log.d("LiteRTLMStream", "done requestId=$requestId reason=native elapsedMs=$elapsed chars=${emittedChars.get()}")
            emitStreamEvent(
              Arguments.createMap().apply {
                putString("requestId", requestId)
                putString("type", "done")
                putDouble("elapsedMs", elapsed.toDouble())
              }
            )
            synchronized(streamLock) {
              activeStreams.remove(requestId)
            }
            executor.execute {
              try {
                conversation.close()
              } catch (_: Throwable) {
                // The stream may already be closed.
              }
            }
          }

          override fun onError(throwable: Throwable) {
            if (!doneEmitted.compareAndSet(false, true)) return
            val elapsed = System.currentTimeMillis() - startedAt
            Log.e("LiteRTLMStream", "error requestId=$requestId", throwable)
            emitStreamEvent(
              Arguments.createMap().apply {
                putString("requestId", requestId)
                putString("type", "error")
                putString("error", throwable.message ?: "LiteRT-LM stream failed.")
                putDouble("elapsedMs", elapsed.toDouble())
              }
            )
            synchronized(streamLock) {
              activeStreams.remove(requestId)
            }
            executor.execute {
              try {
                conversation.close()
              } catch (_: Throwable) {
                // The stream may already be closed.
              }
            }
          }
        }

        if (contents == null) {
          conversation.sendMessageAsync(prompt, callback, emptyMap())
        } else {
          conversation.sendMessageAsync(contents, callback, emptyMap())
        }
        promise.resolve(requestId)
      } catch (throwable: Throwable) {
        promise.reject("LITERT_LM_STREAM_FAILED", throwable.message, throwable)
      }
    }
  }

  @ReactMethod
  fun cancelStream(requestId: String, promise: Promise) {
    executor.execute {
      val conversation = synchronized(streamLock) {
        activeStreams.remove(requestId)
      }
      conversation?.cancelProcess()
      conversation?.close()
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun addListener(eventName: String) = Unit

  @ReactMethod
  fun removeListeners(count: Int) = Unit

  @ReactMethod
  fun close(promise: Promise) {
    executor.execute {
      synchronized(streamLock) {
        activeStreams.values.toList().also { activeStreams.clear() }
      }.forEach { it.close() }
      synchronized(engineLock) {
        closeEngineLocked()
      }
      promise.resolve(null)
    }
  }

  private fun ensureModelLoaded(options: ReadableMap) {
    val modelPath = resolveModelPath(options)
    synchronized(engineLock) {
      if (engine != null && loadedModelPath == modelPath) return
    }

    Engine.setNativeMinLogSeverity(LogSeverity.ERROR)
    val cacheDir = File(reactContext.cacheDir, "litertlm").apply { mkdirs() }
    val newEngine = Engine(
      EngineConfig(
        modelPath = modelPath,
        backend = backendFromOptions(options),
        visionBackend = Backend.CPU(),
        audioBackend = Backend.CPU(),
        cacheDir = cacheDir.absolutePath,
      )
    )
    newEngine.initialize()

    synchronized(engineLock) {
      closeEngineLocked()
      engine = newEngine
      loadedModelPath = modelPath
    }
  }

  private fun createConversationConfig(request: ReadableMap): ConversationConfig {
    val systemInstruction = firstSystemInstruction(request)
    return if (systemInstruction.isNullOrBlank()) {
      ConversationConfig()
    } else {
      ConversationConfig(systemInstruction = Contents.of(systemInstruction))
    }
  }

  private fun buildContents(request: ReadableMap, prompt: String): Contents? {
    val content = mutableListOf<Content>()
    val images = imageBase64Values(request)
    for (image in images) {
      content.add(Content.ImageBytes(Base64.decode(image, Base64.DEFAULT)))
    }
    if (content.isEmpty()) return null
    content.add(Content.Text(prompt))
    return Contents.of(*content.toTypedArray())
  }

  private fun messageText(message: Message): String =
    message.contents.contents
      .filterIsInstance<Content.Text>()
      .joinToString(separator = "") { it.text }

  private fun emitStreamEvent(payload: WritableMap) {
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(STREAM_EVENT, payload)
  }

  private fun imageBase64Values(request: ReadableMap): List<String> {
    val values = mutableListOf<String>()
    val messages = getArray(request, "messages") ?: return values
    for (i in 0 until messages.size()) {
      val message = messages.getMap(i) ?: continue
      val images = getArray(message, "images") ?: continue
      for (j in 0 until images.size()) {
        images.getString(j)?.let(values::add)
      }
    }
    return values
  }

  private fun firstSystemInstruction(request: ReadableMap): String? {
    val messages = getArray(request, "messages") ?: return null
    for (i in 0 until messages.size()) {
      val message = messages.getMap(i) ?: continue
      if (getString(message, "role") == "system") return getString(message, "content")
    }
    return null
  }

  private fun backendFromOptions(options: ReadableMap): Backend {
    return when (getString(options, "backend")?.lowercase()) {
      "gpu" -> Backend.GPU()
      "npu" -> Backend.NPU(nativeLibraryDir = reactContext.applicationInfo.nativeLibraryDir)
      else -> Backend.CPU()
    }
  }

  private fun resolveModelPath(options: ReadableMap): String {
    getString(options, "modelPath")?.let { explicit ->
      if (File(explicit).isFile) return explicit
      throw IllegalArgumentException("LiteRT-LM modelPath does not exist: $explicit")
    }

    val modelFileName = getString(options, "modelFileName") ?: MODEL_FILE_NAME
    val candidates = listOfNotNull(
      File(reactContext.filesDir, "models/$modelFileName"),
      reactContext.getExternalFilesDir(null)?.let { File(it, "models/$modelFileName") },
      File("/sdcard/Download/$modelFileName"),
      File("/data/local/tmp/$modelFileName"),
    )

    candidates.firstOrNull { it.isFile }?.let { return it.absolutePath }

    throw IllegalStateException(
      "LiteRT-LM model file was not found. Expected $modelFileName in one of: " +
        candidates.joinToString { it.absolutePath },
    )
  }

  private fun closeEngineLocked() {
    engine?.close()
    engine = null
    loadedModelPath = null
  }

  private fun getString(map: ReadableMap, key: String): String? =
    if (map.hasKey(key) && !map.isNull(key)) map.getString(key) else null

  private fun getInt(map: ReadableMap, key: String): Int? =
    if (map.hasKey(key) && !map.isNull(key)) map.getInt(key) else null

  private fun getArray(map: ReadableMap, key: String): ReadableArray? =
    if (map.hasKey(key) && !map.isNull(key)) map.getArray(key) else null

  companion object {
    const val NAME = "LiteRTLM"
    const val STREAM_EVENT = "LiteRTLMStream"
    const val MODEL_FILE_NAME = "gemma-4-E2B-it.litertlm"
  }
}
