import React, { useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native'
import { consentApi } from '../services/api'
import { useConsentListener } from '../hooks/useConsentListener'
import type { Consent, ConsentDecision } from '../types'

// ─────────────────────────────────────────────────────────────────────────────
// ConsentScreen
// Menampilkan dan menangani permintaan akses dari admin
// ─────────────────────────────────────────────────────────────────────────────
export default function ConsentScreen() {
  const { pendingConsents, refresh, loading } = useConsentListener()
  const [decidingId, setDecidingId] = useState<string | null>(null)

  async function handleDecide(consentId: string, decision: ConsentDecision) {
    const label = decision === 'ALLOW' ? 'mengizinkan' : 'menolak'
    const actionLabel = decision === 'ALLOW' ? 'Izinkan' : 'Tolak'

    Alert.alert(
      'Konfirmasi',
      `Apakah Anda yakin ingin ${label} permintaan ini?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: actionLabel,
          style: decision === 'DENY' ? 'destructive' : 'default',
          onPress: async () => {
            setDecidingId(consentId)
            try {
              await consentApi.decide(consentId, decision)
              await refresh()
            } catch {
              Alert.alert('Error', 'Gagal memproses permintaan. Coba lagi.')
            } finally {
              setDecidingId(null)
            }
          },
        },
      ]
    )
  }

  function getMinutesLeft(expiresAt: string): number {
    return Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 60_000))
  }

  function renderItem({ item }: { item: Consent }) {
    const isProcessing = decidingId === item.id
    const isScreenShare = item.type === 'SCREEN_SHARE'
    const minutesLeft = getMinutesLeft(item.expiresAt)

    return (
      <View style={styles.card}>
        {/* Card Header */}
        <View style={styles.cardHeader}>
          <Text style={styles.cardIcon}>{isScreenShare ? '🖥️' : '🔧'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardType}>
              {isScreenShare ? 'Screen Share' : 'Remote Assistance'}
            </Text>
            <Text style={styles.cardAdmin}>
              Dari: @{item.adminUser?.username ?? 'Admin'}
            </Text>
          </View>
          <View style={[styles.timerBadge, minutesLeft <= 1 && styles.timerBadgeUrgent]}>
            <Text style={[styles.timerText, minutesLeft <= 1 && styles.timerTextUrgent]}>
              ⏱ {minutesLeft}m
            </Text>
          </View>
        </View>

        {/* Request time */}
        <Text style={styles.cardTime}>
          Diminta: {new Date(item.requestedAt).toLocaleString('id-ID')}
        </Text>

        {/* Action buttons */}
        <View style={styles.cardActions}>
          <TouchableOpacity
            style={[styles.denyBtn, isProcessing && styles.btnDisabled]}
            onPress={() => handleDecide(item.id, 'DENY')}
            disabled={isProcessing}
            activeOpacity={0.8}
          >
            {isProcessing
              ? <ActivityIndicator color="#fca5a5" size="small" />
              : <Text style={styles.denyText}>✕  Tolak</Text>
            }
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.allowBtn, isProcessing && styles.btnDisabled]}
            onPress={() => handleDecide(item.id, 'ALLOW')}
            disabled={isProcessing}
            activeOpacity={0.8}
          >
            {isProcessing
              ? <ActivityIndicator color="#86efac" size="small" />
              : <Text style={styles.allowText}>✓  Izinkan</Text>
            }
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={pendingConsents}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={refresh}
            tintColor="#6366f1"
            colors={['#6366f1']}
          />
        }
        ListHeaderComponent={
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>
              🔒 Setiap permintaan akses dari admin memerlukan persetujuan Anda. Anda bisa menolak kapan saja.
            </Text>
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>✅</Text>
              <Text style={styles.emptyTitle}>Tidak ada permintaan</Text>
              <Text style={styles.emptySub}>Semua permintaan akses sudah ditangani</Text>
            </View>
          ) : null
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  list: { padding: 16, gap: 12 },

  // Info box
  infoBox: {
    backgroundColor: '#0c1a2e',
    borderRadius: 12,
    padding: 14,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: '#1e3a5f',
  },
  infoText: { color: '#475569', fontSize: 12, lineHeight: 18 },

  // Consent card
  card: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#f59e0b30',
    gap: 10,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardIcon: { fontSize: 28 },
  cardType: { color: '#f1f5f9', fontWeight: '700', fontSize: 15 },
  cardAdmin: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  timerBadge: {
    backgroundColor: '#1c1204',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#92400e',
  },
  timerBadgeUrgent: {
    backgroundColor: '#450a0a',
    borderColor: '#ef4444',
  },
  timerText: { color: '#fbbf24', fontSize: 12, fontWeight: '600' },
  timerTextUrgent: { color: '#f87171' },
  cardTime: { color: '#475569', fontSize: 12 },

  // Buttons
  cardActions: { flexDirection: 'row', gap: 10, marginTop: 2 },
  denyBtn: {
    flex: 1,
    backgroundColor: '#7f1d1d',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ef444430',
  },
  allowBtn: {
    flex: 1,
    backgroundColor: '#14532d',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#22c55e30',
  },
  btnDisabled: { opacity: 0.5 },
  denyText: { color: '#fca5a5', fontWeight: '600', fontSize: 14 },
  allowText: { color: '#86efac', fontWeight: '600', fontSize: 14 },

  // Empty
  emptyContainer: { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyIcon: { fontSize: 52 },
  emptyTitle: { color: '#f1f5f9', fontWeight: '700', fontSize: 18 },
  emptySub: { color: '#64748b', fontSize: 14 },
})
