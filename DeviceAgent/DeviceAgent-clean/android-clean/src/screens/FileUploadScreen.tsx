import React, { useState, useCallback } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  FlatList,
  Platform,
} from 'react-native'
import { pick, isCancel, errorCodes } from '@react-native-documents/picker'
import { captureApi } from '../services/api'
import { useAppStore } from '../store/appStore'

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
type UploadStatus = 'pending' | 'uploading' | 'done' | 'error'

type UploadItem = {
  id: string
  name: string
  category: string
  size: number
  status: UploadStatus
  errorMsg?: string
}

type FileCategory = {
  key: string
  label: string
  mime: string[]
}

// ─────────────────────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────────────────────
const CATEGORIES: FileCategory[] = [
  { key: 'GAMBAR', label: '🖼️ Gambar', mime: ['image/*'] },
  { key: 'VIDEO', label: '🎬 Video', mime: ['video/*'] },
  {
    key: 'DOKUMEN', label: '📄 Dokumen', mime: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ]
  },
]

const STATUS_ICON: Record<UploadStatus, string> = {
  pending: '📄',
  uploading: '⏳',
  done: '✅',
  error: '❌',
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function generateId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

// ─────────────────────────────────────────────────────────────────────────────
// FileUploadScreen
// ─────────────────────────────────────────────────────────────────────────────
export default function FileUploadScreen() {
  const { captureSessionId, setCaptureSessionId } = useAppStore()

  const [selectedCategory, setSelectedCategory] = useState('GAMBAR')
  const [uploadList, setUploadList] = useState<UploadItem[]>([])
  const [isUploading, setIsUploading] = useState(false)

  // Update status satu item
  const updateItem = useCallback((id: string, patch: Partial<UploadItem>) => {
    setUploadList((prev) => prev.map((f) => f.id === id ? { ...f, ...patch } : f))
  }, [])

  // Ambil atau buat capture session
  async function getOrCreateSession(): Promise<string> {
    if (captureSessionId) return captureSessionId
    const { data } = await captureApi.activate()
    const id = data.captureSession.id
    setCaptureSessionId(id)
    return id
  }

  // Upload satu file
  async function uploadFile(item: UploadItem, uri: string, type: string, sessionId: string) {
    updateItem(item.id, { status: 'uploading' })
    try {
      const filePayload = {
        uri: Platform.OS === 'android' ? uri : uri.replace('file://', ''),
        type: type || 'application/octet-stream',
        name: item.name,
      }
      await captureApi.ingestFile(sessionId, item.category, filePayload)
      updateItem(item.id, { status: 'done' })
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? 'Upload gagal'
      updateItem(item.id, { status: 'error', errorMsg: msg })
    }
  }

  // Pick file dan upload
  const handlePickAndUpload = useCallback(async () => {
    const category = CATEGORIES.find((c) => c.key === selectedCategory)!

    try {
      const results = await pick({
        type: category.mime,
        allowMultiSelection: true,
      })

      if (!results.length) return

      setIsUploading(true)

      // Dapatkan atau buat session sekali untuk semua file
      let sessionId: string
      try {
        sessionId = await getOrCreateSession()
      } catch {
        Alert.alert('Error', 'Gagal membuat sesi upload.')
        setIsUploading(false)
        return
      }

      // Tambahkan semua file ke list dulu
      const newItems: UploadItem[] = results.map((doc) => ({
        id: generateId(),
        name: doc.name ?? 'file',
        category: selectedCategory,
        size: doc.size ?? 0,
        status: 'pending',
      }))

      setUploadList((prev) => [...newItems, ...prev])

      // Upload satu per satu
      for (let i = 0; i < results.length; i++) {
        const doc = results[i]
        const item = newItems[i]
        await uploadFile(item, doc.uri, doc.type ?? '', sessionId)
      }

    } catch (err: any) {
      if (!isCancel(err) && err?.code !== errorCodes?.OPERATION_CANCELED) {
        Alert.alert('Error', 'Gagal memilih file.')
      }
    } finally {
      setIsUploading(false)
    }
  }, [selectedCategory, captureSessionId])

  // ── Render item ─────────────────────────────────────────────────────────────
  function renderItem({ item }: { item: UploadItem }) {
    return (
      <View style={[styles.fileCard, item.status === 'done' && styles.fileCardDone, item.status === 'error' && styles.fileCardError]}>
        <Text style={styles.fileStatusIcon}>{STATUS_ICON[item.status]}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.fileName} numberOfLines={1}>{item.name}</Text>
          <Text style={styles.fileMeta}>
            {item.category} · {formatSize(item.size)}
            {item.errorMsg ? ` · ${item.errorMsg}` : ''}
          </Text>
        </View>
        {item.status === 'uploading' && (
          <ActivityIndicator size="small" color="#6366f1" />
        )}
      </View>
    )
  }

  const doneCount = uploadList.filter((f) => f.status === 'done').length
  const errorCount = uploadList.filter((f) => f.status === 'error').length

  return (
    <View style={styles.container}>

      {/* Category selector */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>KATEGORI FILE</Text>
        <View style={styles.categoryRow}>
          {CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat.key}
              style={[styles.catBtn, selectedCategory === cat.key && styles.catBtnActive]}
              onPress={() => setSelectedCategory(cat.key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.catText, selectedCategory === cat.key && styles.catTextActive]}>
                {cat.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Upload button */}
      <TouchableOpacity
        style={[styles.uploadBtn, isUploading && styles.uploadBtnDisabled]}
        onPress={handlePickAndUpload}
        disabled={isUploading}
        activeOpacity={0.8}
      >
        {isUploading
          ? <ActivityIndicator color="#fff" />
          : <Text style={styles.uploadBtnText}>+ Pilih & Upload File</Text>
        }
      </TouchableOpacity>

      {/* Stats */}
      {uploadList.length > 0 && (
        <View style={styles.statsRow}>
          <Text style={styles.statItem}>Total: {uploadList.length}</Text>
          <Text style={[styles.statItem, { color: '#10b981' }]}>✅ {doneCount}</Text>
          {errorCount > 0 && (
            <Text style={[styles.statItem, { color: '#ef4444' }]}>❌ {errorCount}</Text>
          )}
        </View>
      )}

      {/* File list */}
      <Text style={styles.sectionLabel}>RIWAYAT UPLOAD</Text>
      <FlatList
        data={uploadList}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>📁</Text>
            <Text style={styles.emptyText}>Belum ada file diupload</Text>
          </View>
        }
      />

    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', padding: 16, gap: 14 },

  // Section
  section: { gap: 8 },
  sectionLabel: {
    fontSize: 11,
    color: '#475569',
    fontWeight: '700',
    letterSpacing: 1,
  },

  // Category
  categoryRow: { flexDirection: 'row', gap: 8 },
  catBtn: {
    flex: 1,
    backgroundColor: '#1e293b',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  catBtnActive: {
    backgroundColor: '#312e81',
    borderColor: '#6366f1',
  },
  catText: { color: '#64748b', fontSize: 12, fontWeight: '500' },
  catTextActive: { color: '#a5b4fc' },

  // Upload button
  uploadBtn: {
    backgroundColor: '#4f46e5',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  uploadBtnDisabled: { opacity: 0.55 },
  uploadBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  // Stats
  statsRow: {
    flexDirection: 'row',
    gap: 16,
    paddingHorizontal: 2,
  },
  statItem: { fontSize: 13, color: '#94a3b8', fontWeight: '500' },

  // File list
  list: { gap: 8, paddingBottom: 20 },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 13,
    gap: 11,
    borderWidth: 1,
    borderColor: '#334155',
  },
  fileCardDone: {
    borderColor: '#166534',
    backgroundColor: '#0f2318',
  },
  fileCardError: {
    borderColor: '#7f1d1d',
    backgroundColor: '#1a0808',
  },
  fileStatusIcon: { fontSize: 20 },
  fileName: { color: '#f1f5f9', fontSize: 13, fontWeight: '500' },
  fileMeta: { color: '#64748b', fontSize: 11, marginTop: 2 },

  // Empty
  empty: { alignItems: 'center', paddingTop: 40, gap: 10 },
  emptyIcon: { fontSize: 40 },
  emptyText: { color: '#475569', fontSize: 14 },
})
