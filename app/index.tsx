import { StyleSheet, Text, View } from 'react-native';

export default function PhaseZeroPlaceholderScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>SPENDLY</Text>
      <Text style={styles.subtitle}>Phase 0 Setup Ready</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#111827',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 14,
    color: '#4b5563',
  },
});
