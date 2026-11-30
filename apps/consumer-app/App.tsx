import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StateView } from './src/components/ui';
import { AuthProvider, useAuth } from './src/lib/auth-context';
import { CONSUMER_COPY } from './src/lib/copy';
import { AccountScreen } from './src/screens/AccountScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { ExtrasScreen } from './src/screens/ExtrasScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { PaymentsScreen } from './src/screens/PaymentsScreen';
import { RegisterScreen } from './src/screens/RegisterScreen';
import { colors, spacing } from './src/theme';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function ConsumerTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        tabBarIcon: ({ color, size }) => {
          const iconName =
            route.name === 'Home'
              ? 'home-outline'
              : route.name === 'MilkPlan'
                ? 'calendar-outline'
                : route.name === 'Extras'
                  ? 'bag-handle-outline'
                  : route.name === 'Payments'
                    ? 'card-outline'
                    : 'person-circle-outline';
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: 'Home' }} />
      <Tab.Screen
        name="MilkPlan"
        component={CalendarScreen}
        options={{ title: 'Milk Plan' }}
      />
      <Tab.Screen
        name="Extras"
        component={ExtrasScreen}
        options={{ title: 'Extras' }}
      />
      <Tab.Screen
        name="Payments"
        component={PaymentsScreen}
        options={{ title: 'Payments' }}
      />
      <Tab.Screen
        name="Account"
        component={AccountScreen}
        options={{ title: 'Account' }}
      />
    </Tab.Navigator>
  );
}

function RootNavigator() {
  const { status, authError, refreshUser, logout } = useAuth();

  if (status === 'loading') {
    return (
      <View style={styles.centered}>
        <StateView
          mode="loading"
          title="Organic HILLS"
          message="Checking your sign-in session..."
        />
      </View>
    );
  }

  if (status === 'error') {
    return (
      <View style={styles.centered}>
        <StateView
          mode="error"
          title="Connection Issue"
          message={authError ?? CONSUMER_COPY.sessionCheckErrorMessage}
          actionLabel="Try Again"
          onAction={() => void refreshUser()}
        />
      </View>
    );
  }

  if (status === 'wrong_role') {
    return (
      <View style={styles.centered}>
        <StateView
          mode="error"
          title="Different Account Type"
          message={CONSUMER_COPY.wrongRoleMessage}
          actionLabel="Sign Out"
          onAction={() => void logout()}
        />
      </View>
    );
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {status === 'authenticated' ? (
        <Stack.Screen name="ConsumerHome" component={ConsumerTabs} />
      ) : (
        <>
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Register" component={RegisterScreen} />
        </>
      )}
    </Stack.Navigator>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NavigationContainer>
          <StatusBar style="dark" />
          <RootNavigator />
        </NavigationContainer>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    backgroundColor: colors.canvas,
    justifyContent: 'center',
    padding: spacing.lg,
  },
});
