// נקודת הכניסה: קודם מגדירים את משימות הרקע (גיאופנסינג, ווידג'טים וביטול תזכורות), ואז טוענים את Expo Router.
import './src/features/geofence/task';
import './src/features/geofence/keepAlive';
import './src/features/widgets/register';
import './src/features/notifications/reminderTask';
import 'expo-router/entry';
