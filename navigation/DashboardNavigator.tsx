import { createNativeStackNavigator } from '@react-navigation/native-stack';
import DashboardScreen from '../screens/dashboard/DashboardScreen';
import OrderFormScreen from '../screens/orders/OrderFormScreen';
import OrderDetailScreen from '../screens/orders/OrderDetailScreen';
import MeasurementFormScreen from '../screens/customers/MeasurementFormScreen';
import BillFormScreen from '../screens/billing/BillFormScreen';
import BillDetailScreen from '../screens/billing/BillDetailScreen';
import NotificationsScreen from '../screens/dashboard/NotificationsScreen';
import CalendarScreen from '../screens/dashboard/CalendarScreen';
import TransactionsScreen from '../screens/dashboard/TransactionsScreen';
import SearchScreen from '../screens/dashboard/SearchScreen';
// The full assistant is paused for now: the AI card opens a "coming soon" page with a request form.
// To switch it back on, import AIOrderAssistantScreen from '../screens/ai/AIOrderAssistantScreen' and use it below.
import AIComingSoonScreen from '../screens/ai/AIComingSoonScreen';
import type { DashboardStackParamList } from './types';

const Stack = createNativeStackNavigator<DashboardStackParamList>();

export function DashboardNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Dashboard" component={DashboardScreen} />
      <Stack.Screen name="OrderForm" component={OrderFormScreen} />
      <Stack.Screen name="OrderDetail" component={OrderDetailScreen} />
      <Stack.Screen name="MeasurementForm" component={MeasurementFormScreen} />
      <Stack.Screen name="BillForm" component={BillFormScreen} />
      <Stack.Screen name="BillDetail" component={BillDetailScreen} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
      <Stack.Screen name="Calendar" component={CalendarScreen} />
      <Stack.Screen name="Transactions" component={TransactionsScreen} />
      <Stack.Screen name="Search" component={SearchScreen} />
      <Stack.Screen name="AIOrderAssistant" component={AIComingSoonScreen} />
    </Stack.Navigator>
  );
}
