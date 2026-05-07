package com.pikerush.freefoodnearme.litertlm

import android.util.Base64
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.LogSeverity
import java.io.File
import java.util.concurrent.Executors

class LiteRTLMModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {
  private val executor = Executors.newSingleThreadExecutor()
  private val engineLock = Any()
  private var engine: Engine? = null
  private var loadedModelPath: String? = null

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
  fun close(promise: Promise) {
    executor.execute {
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

  private fun getArray(map: ReadableMap, key: String): ReadableArray? =
    if (map.hasKey(key) && !map.isNull(key)) map.getArray(key) else null

  companion object {
    const val NAME = "LiteRTLM"
    const val MODEL_FILE_NAME = "gemma-4-E2B-it.litertlm"
  }
}
