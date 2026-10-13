package com.itwrx.localscout

import android.app.Activity
import android.content.ContentUris
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.DocumentsContract
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.security.MessageDigest
import java.util.concurrent.Executors

/** MediaStore creates public backups without a picker on Android 10+.
 * After reinstall, SAF grants access only to the LocalScout folder selected
 * by the user. No broad storage permission or direct file access is used. */
class LocalBackupModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val executor = Executors.newSingleThreadExecutor()
  private val relativePath = "${Environment.DIRECTORY_DOWNLOADS}/LocalScout/"
  private val maxBytes = 32 * 1024 * 1024
  private val resolver get() = context.contentResolver
  private val preferences = context.getSharedPreferences("localscout_backup_folder", 0)
  private val treePreference = "tree_uri"
  private val restoreRequestCode = 48721
  private var restoreAccessPromise: Promise? = null
  private data class BackupFile(val name: String, val uri: Uri, val size: Long)

  override fun getName() = "LocalScoutBackupStorage"
  private val activityListener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      if (requestCode != restoreRequestCode) return
      val pending = restoreAccessPromise ?: return
      restoreAccessPromise = null
      val uri = data?.data
      if (resultCode != Activity.RESULT_OK || uri == null) {
        pending.reject("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED", "LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED"); return
      }
      try {
        // This feature needs only the existing LocalScout folder, never the
        // Downloads root, another provider, or unrelated directories.
        require(uri.authority == "com.android.externalstorage.documents" &&
          DocumentsContract.getTreeDocumentId(uri) == "primary:Download/LocalScout") { "LOCAL_BACKUP_WRONG_FOLDER" }
        val flags = (data?.flags ?: 0) and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        require(flags == (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)) { "LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED" }
        resolver.takePersistableUriPermission(uri, flags)
        preferences.edit().putString(treePreference, uri.toString()).apply()
        pending.resolve(null)
      } catch (error: Exception) { pending.reject("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED", error.message, error) }
    }
  }
  init { context.addActivityEventListener(activityListener) }

  override fun invalidate() {
    context.removeActivityEventListener(activityListener)
    restoreAccessPromise?.reject("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED", "LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED")
    restoreAccessPromise = null
    executor.shutdown()
    super.invalidate()
  }

  @ReactMethod
  fun requestRestoreAccess(promise: Promise) {
    if (selectedTree() != null) { promise.resolve(null); return }
    val activity = context.currentActivity
    if (activity == null || restoreAccessPromise != null) {
      promise.reject("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED", "LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED"); return
    }
    activity.runOnUiThread {
      restoreAccessPromise = promise
      try {
        activity.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            putExtra(DocumentsContract.EXTRA_INITIAL_URI,
              DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Download/LocalScout"))
          }
        }, restoreRequestCode)
      } catch (error: Exception) {
        restoreAccessPromise = null
        promise.reject("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED", "LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED", error)
      }
    }
  }

  private fun run(promise: Promise, action: () -> Any?) {
    executor.execute {
      try { promise.resolve(action()) }
      catch (error: Exception) { promise.reject("LOCAL_BACKUP_STORAGE_FAILED", error.message, error) }
    }
  }

  private fun selectedTree(): Uri? {
    val stored = preferences.getString(treePreference, null) ?: return null
    val uri = Uri.parse(stored)
    if (resolver.persistedUriPermissions.any { it.uri == uri && it.isReadPermission && it.isWritePermission }) return uri
    preferences.edit().remove(treePreference).apply()
    return null
  }

  private fun treeFiles(tree: Uri): List<BackupFile> {
    val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
    val files = mutableListOf<BackupFile>()
    resolver.query(children, arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID,
      DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_SIZE,
      DocumentsContract.Document.COLUMN_MIME_TYPE), null, null, null)?.use { cursor ->
      while (cursor.moveToNext()) {
        val name = cursor.getString(1)
        if (validName(name) && cursor.getString(3) != DocumentsContract.Document.MIME_TYPE_DIR) {
          files.add(BackupFile(name, DocumentsContract.buildDocumentUriUsingTree(tree, cursor.getString(0)), cursor.getLong(2)))
        }
      }
    } ?: throw IllegalStateException("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED")
    return files
  }

  private fun validName(name: String): Boolean =
    name.matches(Regex("[A-Za-z0-9._-]{1,180}")) &&
      ((name.startsWith("localscout-backup") && name.endsWith(".localscoutbackup")) ||
       (name.startsWith("localscout-recovery-key-") && name.endsWith(".json")))

  private fun list(): List<BackupFile> {
    selectedTree()?.let { return treeFiles(it) }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw SecurityException("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED")
    val collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    val files = mutableListOf<BackupFile>()
    resolver.query(collection, arrayOf(MediaStore.Downloads._ID, MediaStore.Downloads.DISPLAY_NAME, MediaStore.Downloads.SIZE),
      "${MediaStore.Downloads.RELATIVE_PATH} = ? AND ${MediaStore.Downloads.IS_PENDING} = 0", arrayOf(relativePath), null)?.use { cursor ->
      while (cursor.moveToNext()) {
        val name = cursor.getString(1)
        if (validName(name)) files.add(BackupFile(name, ContentUris.withAppendedId(collection, cursor.getLong(0)), cursor.getLong(2)))
      }
    }
    return files
  }

  @ReactMethod
  fun listFiles(promise: Promise) = run(promise) {
    val result = Arguments.createArray()
    list().forEach { file ->
      result.pushMap(Arguments.createMap().apply {
        putString("name", file.name); putString("uri", file.uri.toString()); putDouble("size", file.size.toDouble())
      })
    }
    result
  }

  @ReactMethod
  fun writeFile(name: String, text: String, promise: Promise) = run(promise) {
    require(validName(name)) { "LOCAL_BACKUP_INVALID_FILENAME" }
    val bytes = text.toByteArray(Charsets.UTF_8)
    require(bytes.size <= maxBytes) { "BACKUP_IMPORT_TOO_LARGE" }
    // Never replace an existing key or backup, including files from another
    // installation that MediaStore does not grant this installation access to.
    if (list().any { it.name == name }) throw IllegalStateException("LOCAL_BACKUP_FILE_EXISTS")
    val tree = selectedTree()
    if (tree != null) {
      val parent = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
      val uri = DocumentsContract.createDocument(resolver, parent, "application/octet-stream", name)
        ?: throw IllegalStateException("LOCAL_BACKUP_WRITE_FAILED")
      try {
        // Verify both the provider's name and contents before pruning any
        // previous backup. A collision must never silently rename a key.
        check(treeFiles(tree).any { it.uri == uri && it.name == name }) { "LOCAL_BACKUP_FILE_EXISTS" }
        (resolver.openOutputStream(uri, "w") ?: throw IllegalStateException("LOCAL_BACKUP_WRITE_FAILED")).use { it.write(bytes) }
        verify(bytes, resolver.openInputStream(uri) ?: throw IllegalStateException("LOCAL_BACKUP_WRITE_FAILED"))
        return@run uri.toString()
      } catch (error: Exception) { DocumentsContract.deleteDocument(resolver, uri); throw error }
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw SecurityException("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED")
    val collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    val uri = resolver.insert(collection, ContentValues().apply {
      put(MediaStore.Downloads.DISPLAY_NAME, name)
      put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream")
      put(MediaStore.Downloads.RELATIVE_PATH, relativePath)
      put(MediaStore.Downloads.IS_PENDING, 1)
    }) ?: throw IllegalStateException("LOCAL_BACKUP_WRITE_FAILED")
    try {
      (resolver.openOutputStream(uri, "w") ?: throw IllegalStateException("LOCAL_BACKUP_WRITE_FAILED")).use { it.write(bytes) }
      verify(bytes, resolver.openInputStream(uri) ?: throw IllegalStateException("LOCAL_BACKUP_WRITE_FAILED"))
      check(resolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null) == 1) { "LOCAL_BACKUP_WRITE_FAILED" }
      uri.toString()
    } catch (error: Exception) { resolver.delete(uri, null, null); throw error }
  }

  private fun verify(expected: ByteArray, stream: InputStream) {
    val digest = MessageDigest.getInstance("SHA-256")
    stream.use { input ->
      val buffer = ByteArray(8192)
      var read = input.read(buffer)
      while (read >= 0) { digest.update(buffer, 0, read); read = input.read(buffer) }
    }
    check(MessageDigest.isEqual(MessageDigest.getInstance("SHA-256").digest(expected), digest.digest())) { "LOCAL_BACKUP_WRITE_FAILED" }
  }

  @ReactMethod
  fun readFile(uriString: String, requestedLimit: Double, promise: Promise) = run(promise) {
    val file = list().find { it.uri.toString() == uriString } ?: throw SecurityException("LOCAL_BACKUP_FILE_UNAVAILABLE")
    val limit = requestedLimit.toInt().coerceIn(1, maxBytes)
    require(file.size <= limit) { "BACKUP_IMPORT_TOO_LARGE" }
    val stream = resolver.openInputStream(file.uri) ?: throw IllegalStateException("BACKUP_IMPORT_EMPTY")
    stream.use { input ->
      val output = ByteArrayOutputStream()
      val buffer = ByteArray(8192)
      var read = input.read(buffer)
      while (read >= 0) {
        require(output.size().toLong() + read <= limit) { "BACKUP_IMPORT_TOO_LARGE" }
        output.write(buffer, 0, read); read = input.read(buffer)
      }
      output.toString("UTF-8")
    }
  }

  @ReactMethod
  fun deleteFile(uriString: String, promise: Promise) = run(promise) {
    val file = list().find { it.uri.toString() == uriString } ?: throw SecurityException("LOCAL_BACKUP_FILE_UNAVAILABLE")
    if (DocumentsContract.isDocumentUri(context, file.uri)) {
      check(DocumentsContract.deleteDocument(resolver, file.uri)) { "LOCAL_BACKUP_DELETE_FAILED" }
    } else {
      check(resolver.delete(file.uri, null, null) == 1) { "LOCAL_BACKUP_DELETE_FAILED" }
    }
    null
  }
}

class LocalBackupPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(LocalBackupModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
