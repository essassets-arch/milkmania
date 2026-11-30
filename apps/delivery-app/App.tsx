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
import { DELIVERY_COPY } from './src/lib/copy';
import { AccountScreen } from './src/screens/AccountScreen';
import { AddCustomerScreen } from './src/screens/AddCustomerScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MySubmissionsScreen } from './src/screens/MySubmissionsScreen';
import { TodayRouteScreen } from './src/screens/TodayRouteScreen';
import { colors, spacing } from './src/theme';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function PartnerTabs() {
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
            route.name === 'Today'
              ? 'bicycle-outline'
              : route.name === 'AddCustomer'
                ? 'person-add-outline'
                : route.name === 'MyRequests'
                  ? 'list-outline'
                  : 'person-circle-outline';
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="Today"
        component={TodayRouteScreen}
        options={{ title: 'Today' }}
      />
      <Tab.Screen
        name="AddCustomer"
        component={AddCustomerScreen}
        options={{ title: 'Add Customer' }}
      />
      <Tab.Screen
        name="MyRequests"
        component={MySubmissionsScreen}
        options={{ title: 'My Requests' }}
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
          title="Organic HILLS Delivery"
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
          message={authError ?? DELIVERY_COPY.sessionCheckErrorMessage}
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
          message={DELIVERY_COPY.wrongRoleMessage}
          actionLabel="Sign Out"
          onAction={() => void logout()}
        />
      </View>
    );
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {status === 'authenticated' ? (
        <Stack.Screen name="PartnerHome" component={PartnerTabs} />
      ) : (
        <Stack.Screen name="Login" component={LoginScreen} />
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
