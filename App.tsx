import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity, FlatList,
  Alert, StatusBar, ActivityIndicator, SafeAreaView, Platform, Modal
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import {
  Mic, CheckCircle, Plus, Server, WifiOff, RefreshCw, Smartphone,
  Repeat, Keyboard, X, Volume2
} from 'lucide-react-native';

// --- TIPOS DE DATOS ---
interface Turn {
  id: number;
  code: string;
  status: string;
}

// --- FUNCIÓN AUXILIAR (IP vs Ngrok) ---
const getBaseUrl = (input: string) => {
  if (!input) return '';
  if (input.startsWith('http')) {
    return input.replace(/\/$/, "");
  }
  return `http://${input}:3000`;
};

export default function App() {
  // --- ESTADOS ---
  const [ip, setIp] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [waitingList, setWaitingList] = useState<Turn[]>([]);
  const [activeTurn, setActiveTurn] = useState<Turn | null>(null);

  // UX
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Manual Input
  const [modalVisible, setModalVisible] = useState(false);
  const [manualCode, setManualCode] = useState('');

  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // --- 1. INICIALIZACIÓN ---
  useEffect(() => {
    AsyncStorage.getItem('server_ip').then(val => {
      if (val) {
        setIp(val);
        checkConnection(val, true);
      }
    });
    return () => stopPolling();
  }, []);

  // --- 2. POLLING (Sincronización automática) ---
  useEffect(() => {
    if (isConnected) {
      fetchData();
      intervalRef.current = setInterval(fetchData, 2000);
    } else {
      stopPolling();
    }
    return () => stopPolling();
  }, [isConnected]);

  const stopPolling = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
  };

  // --- CONEXIÓN ---
  const checkConnection = async (serverIp: string, silent = false) => {
    if (!serverIp) return Alert.alert("Error", "Ingresa una IP válida");
    try {
      if (!silent) setLoading(true);
      const baseUrl = getBaseUrl(serverIp);
      const url = `${baseUrl}/api/health`;

      // Intentar con fetch nativo (más confiable en React Native que axios)
      let data: any = null;
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);
        data = await res.json();
      } catch {
        // Fallback a axios si fetch falla
        const res = await axios.get(url, { timeout: 5000 });
        data = res.data;
      }

      if (data && data.ok) {
        setIsConnected(true);
        await AsyncStorage.setItem('server_ip', serverIp);
        if (!silent) {
          Alert.alert("Conectado", `Servidor NextCall encontrado en ${data.ip}:${data.port}`);
        }
      } else {
        throw new Error('Health check: respuesta inesperada');
      }
    } catch (error: any) {
      if (!silent) {
        const detail = error?.message || String(error);
        Alert.alert(
          "Error de Conexión",
          `No se pudo conectar al servidor.\n\nDetalle: ${detail}\n\nVerifica que:\n1. La PC esté encendida con NextCall abierto\n2. El celular esté en la misma red WiFi\n3. La IP sea correcta`
        );
      }
      setIsConnected(false);
    } finally {
      setLoading(false);
    }
  };

  // --- OBTENER DATOS ---
  const fetchData = async () => {
    try {
      const baseUrl = getBaseUrl(ip);
      const url = `${baseUrl}/api/turns`;

      // Usar fetch nativo como primario para consistencia
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);
        const data = await res.json();
        setWaitingList(data.waiting || []);
        setActiveTurn(data.active || null);
      } catch {
        // Fallback a axios
        const res = await axios.get(url, { timeout: 5000 });
        setWaitingList(res.data.waiting || []);
        setActiveTurn(res.data.active || null);
      }
    } catch (error) {
      // Silencioso (pérdida momentánea de señal)
    }
  };

  // =========================================================
  // --- LÓGICA DE VOZ Y ACCIONES ---
  // =========================================================

  // 1. GENERAR TICKET NUEVO
  const handleCreate = async () => {
    try {
      setRefreshing(true);
      const baseUrl = getBaseUrl(ip);
      await fetch(`${baseUrl}/api/turns`, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      await fetchData();
      setRefreshing(false);
    } catch (error) {
      setRefreshing(false);
      Alert.alert("Error", "No se pudo crear.");
    }
  };

  // 2. LLAMAR / VOCEAR (Desde la lista de espera)
  const handleCall = async (id: number, code: string) => {
    try {
      const baseUrl = getBaseUrl(ip);
      await fetch(`${baseUrl}/api/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, code }),
      });
    } catch (error) {
      Alert.alert("Error", "Fallo al llamar. Verifica conexión.");
    }
  };

  // 3. RE-LLAMAR (Volver a decir el turno activo)
  const handleRecall = async () => {
    if (!activeTurn) return;
    try {
      const baseUrl = getBaseUrl(ip);
      await fetch(`${baseUrl}/api/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: activeTurn.id, code: activeTurn.code }),
      });
      Alert.alert("Voceando", `Repitiendo llamado para ${activeTurn.code}`);
    } catch (error) {
      Alert.alert("Error", "No se pudo re-llamar.");
    }
  };

  // 4. LLAMADA MANUAL (Escribir cualquier cosa y vocearlo)
  const handleManualCall = async () => {
    if (!manualCode.trim()) return;
    try {
      const baseUrl = getBaseUrl(ip);
      await fetch(`${baseUrl}/api/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 0, code: manualCode.toUpperCase() }),
      });
      setModalVisible(false);
      setManualCode('');
    } catch (error) {
      Alert.alert("Error", "No se pudo enviar voz manual.");
    }
  };

  // 5. COMPLETAR (Sacar de pantalla)
  const handleComplete = async (id: number) => {
    try {
      const baseUrl = getBaseUrl(ip);
      await fetch(`${baseUrl}/api/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      setWaitingList(prev => prev.filter(t => t.id !== id));
    } catch (error) {
      Alert.alert("Error", "Fallo al finalizar.");
    }
  };

  // ==========================================
  // VISTA 1: LOGIN
  // ==========================================
  if (!isConnected) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor="#000033" />
        <View style={styles.contentCenter}>
          <View style={styles.loginCard}>
            <View style={styles.iconCircle}>
              <Smartphone color="#456df2" size={40} />
            </View>
            <Text style={styles.title}>NextCall</Text>
            <Text style={styles.subtitle}>Gestión de Turnos</Text>

            <View style={styles.inputContainer}>
              <Server color="#71717a" size={20} style={{ marginRight: 10 }} />
              <TextInput
                style={styles.input}
                placeholder="IP Local o URL Ngrok"
                placeholderTextColor="#52525b"
                value={ip}
                onChangeText={setIp}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <TouchableOpacity
              style={styles.buttonPrimary}
              onPress={() => checkConnection(ip)}
              disabled={loading}
            >
              {loading ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>CONECTAR</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // ==========================================
  // VISTA 2: DASHBOARD (COMANDERA)
  // ==========================================
  return (
    <SafeAreaView style={styles.dashboard}>
      <StatusBar barStyle="light-content" backgroundColor="#000033" />

      {/* HEADER */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>NextCall</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={styles.dot} />
            <Text style={styles.headerSubtitle}>Conectado</Text>
          </View>
        </View>
        <TouchableOpacity onPress={() => setIsConnected(false)} style={styles.disconnectBtn}>
          <WifiOff color="#ef4444" size={20} />
        </TouchableOpacity>
      </View>

      {/* TARJETA DE TURNO ACTIVO + RE-LLAMAR */}
      <View style={styles.activeCard}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={styles.activeLabel}>EN PANTALLA (ACTUAL)</Text>
            <Text style={styles.activeNumber}>{activeTurn ? activeTurn.code : '--'}</Text>
          </View>

          {/* BOTÓN RE-LLAMAR (RECALL) */}
          {activeTurn && (
            <TouchableOpacity style={styles.recallBtn} onPress={handleRecall}>
              <Repeat color="white" size={24} />
              <Text style={styles.recallText}>RE-LLAMAR</Text>
            </TouchableOpacity>
          )}
        </View>

        {activeTurn ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>TURNO ABIERTO</Text>
          </View>
        ) : (
          <Text style={{ color: '#52525b', marginTop: 5 }}>Caja Libre</Text>
        )}
      </View>

      {/* ACCIONES: NUEVO + MANUAL */}
      <View style={styles.actionRow}>
        <TouchableOpacity
          style={[styles.fab, { flex: 2 }]}
          onPress={handleCreate}
          disabled={refreshing}
        >
          {refreshing ? <ActivityIndicator color="white" /> : <Plus color="white" size={24} />}
          <Text style={styles.fabText}>GENERAR TICKET</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.fabSecondary, { flex: 1 }]}
          onPress={() => setModalVisible(true)}
        >
          <Keyboard color="white" size={24} />
          <Text style={styles.fabTextSec}>MANUAL</Text>
        </TouchableOpacity>
      </View>

      {/* LISTA DE ESPERA */}
      <View style={styles.listContainer}>
        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>En Espera ({waitingList.length})</Text>
          {waitingList.length > 0 && <ActivityIndicator size="small" color="#456df2" />}
        </View>

        <FlatList
          data={waitingList}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={{ paddingBottom: 20 }}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardLeft}>
                <Text style={styles.cardCode}>{item.code}</Text>
                <Text style={styles.cardId}>#{item.id}</Text>
              </View>

              <View style={styles.cardActions}>
                {/* BOTÓN: LLAMAR (Principal) */}
                <TouchableOpacity
                  style={styles.btnCall}
                  onPress={() => handleCall(item.id, item.code)}
                >
                  <Volume2 color="white" size={20} />
                  <Text style={styles.btnTextCall}>LLAMAR</Text>
                </TouchableOpacity>

                {/* BOTÓN: COMPLETAR (Check) */}
                <TouchableOpacity
                  style={styles.btnDone}
                  onPress={() => handleComplete(item.id)}
                >
                  <CheckCircle color="#71717a" size={24} />
                </TouchableOpacity>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <RefreshCw color="#3f3f46" size={40} />
              <Text style={styles.emptyText}>Sin cola de espera.</Text>
            </View>
          }
        />
      </View>

      {/* MODAL MANUAL */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Llamado Manual</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <X color="#a1a1aa" size={24} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalLabel}>Ingresa nombre o número:</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Ej: MESA 5"
              placeholderTextColor="#52525b"
              value={manualCode}
              onChangeText={setManualCode}
              autoCapitalize="characters"
              autoFocus={true}
            />

            <TouchableOpacity style={styles.modalButton} onPress={handleManualCall}>
              <Mic color="white" size={24} />
              <Text style={styles.modalButtonText}>VOCEAR AHORA</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

// --- ESTILOS (Paleta NextCall: #456df2, #3c4add, #000033) ---
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000033' },
  contentCenter: { flex: 1, justifyContent: 'center', padding: 24 },

  // Login
  loginCard: { backgroundColor: '#0a0a4a', padding: 32, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(69,109,242,0.3)', alignItems: 'center', elevation: 10 },
  iconCircle: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#0a0a4a', justifyContent: 'center', alignItems: 'center', marginBottom: 24, borderWidth: 2, borderColor: '#3c4add' },
  title: { color: 'white', fontSize: 26, fontWeight: '800', marginBottom: 8 },
  subtitle: { color: '#a1a1aa', textAlign: 'center', marginBottom: 32, fontSize: 14 },
  inputContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0d0d5a', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(69,109,242,0.3)', paddingHorizontal: 16, marginBottom: 24, width: '100%' },
  input: { flex: 1, color: 'white', paddingVertical: 16, fontSize: 14, fontWeight: '500' },
  buttonPrimary: { backgroundColor: '#456df2', paddingVertical: 18, borderRadius: 16, alignItems: 'center', width: '100%', elevation: 5 },
  buttonText: { color: 'white', fontWeight: 'bold', fontSize: 16, letterSpacing: 0.5 },

  // Dashboard
  dashboard: { flex: 1, backgroundColor: '#000033', paddingTop: Platform.OS === 'android' ? 30 : 0 },
  header: { paddingHorizontal: 24, paddingVertical: 20, backgroundColor: '#000033', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(69,109,242,0.2)' },
  headerTitle: { color: 'white', fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  headerSubtitle: { color: '#a1a1aa', fontWeight: '500', fontSize: 12 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#22c55e', marginRight: 6 },
  disconnectBtn: { padding: 10, backgroundColor: '#0d0d5a', borderRadius: 12 },

  // Active Card
  activeCard: { margin: 20, padding: 24, backgroundColor: '#0a0a4a', borderRadius: 24, borderWidth: 1, borderColor: 'rgba(69,109,242,0.3)' },
  activeLabel: { color: '#a1a1aa', fontWeight: 'bold', fontSize: 11, marginBottom: 5, letterSpacing: 1 },
  activeNumber: { color: '#456df2', fontSize: 48, fontWeight: '900', letterSpacing: -2 },
  badge: { backgroundColor: '#3c4add', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#456df2', alignSelf: 'flex-start', marginTop: 10 },
  badgeText: { color: '#c7d2fe', fontSize: 10, fontWeight: 'bold' },

  // Recall Button
  recallBtn: { backgroundColor: '#0d0d5a', padding: 12, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(69,109,242,0.3)', minWidth: 100 },
  recallText: { color: 'white', fontSize: 10, fontWeight: 'bold', marginTop: 4 },

  // Actions
  actionRow: { flexDirection: 'row', paddingHorizontal: 20, gap: 12, marginBottom: 20 },
  fab: { backgroundColor: '#456df2', padding: 16, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, elevation: 4 },
  fabSecondary: { backgroundColor: '#0d0d5a', padding: 16, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: 'rgba(69,109,242,0.3)' },
  fabText: { color: 'white', fontWeight: 'bold', fontSize: 14 },
  fabTextSec: { color: '#a1a1aa', fontWeight: 'bold', fontSize: 14 },

  // List
  listContainer: { flex: 1, backgroundColor: '#0a0a4a', borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 24 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  sectionTitle: { color: 'white', fontWeight: 'bold', fontSize: 16 },
  card: { backgroundColor: '#0d0d5a', padding: 16, borderRadius: 18, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(69,109,242,0.3)' },
  cardLeft: { flex: 1 },
  cardCode: { color: 'white', fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  cardId: { color: '#7171aa', fontSize: 12, fontWeight: '500', marginTop: 2 },
  cardActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },

  // Botones Lista
  btnCall: { backgroundColor: '#456df2', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 18, borderRadius: 12 },
  btnTextCall: { color: 'white', fontWeight: 'bold', fontSize: 14, letterSpacing: 0.5 },
  btnDone: { padding: 12, backgroundColor: '#0a0a4a', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(69,109,242,0.3)' },

  emptyState: { alignItems: 'center', justifyContent: 'center', marginTop: 60, opacity: 0.5 },
  emptyText: { color: '#7171aa', marginTop: 10, fontSize: 16 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,51,0.9)', justifyContent: 'center', padding: 20 },
  modalContent: { backgroundColor: '#0a0a4a', borderRadius: 24, padding: 24, borderWidth: 1, borderColor: 'rgba(69,109,242,0.3)' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { color: 'white', fontSize: 20, fontWeight: 'bold' },
  modalLabel: { color: '#a1a1aa', marginBottom: 10 },
  modalInput: { backgroundColor: '#0d0d5a', color: 'white', fontSize: 28, fontWeight: 'bold', textAlign: 'center', padding: 20, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(69,109,242,0.3)', marginBottom: 24 },
  modalButton: { backgroundColor: '#456df2', padding: 18, borderRadius: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10 },
  modalButtonText: { color: 'white', fontWeight: 'bold', fontSize: 16 }
});