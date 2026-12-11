import '@azure/core-asynciterator-polyfill';
import { registerRootComponent } from 'expo';
// Location tasks must be defined before the app starts (they also run when the app is closed).
import './src/location';
import App from './src/App';

registerRootComponent(App);
