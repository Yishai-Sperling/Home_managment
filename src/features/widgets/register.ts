import { Platform } from 'react-native';
import { registerWidgets } from './handler';

// מיובא מ-index.js, כדי שהווידג'טים יעבדו גם כשהאפליקציה סגורה
if (Platform.OS === 'android') registerWidgets();
