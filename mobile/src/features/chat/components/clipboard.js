// Copies text to the clipboard. Returns true when it worked.
// On the phone this needs the expo-clipboard package inside the installed app: after adding it, rebuild the app once.
import { Platform } from 'react-native';

export async function copyText(text) {
  try {
    if (Platform.OS === 'web') {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const Clipboard = require('expo-clipboard');
    await Clipboard.setStringAsync(String(text));
    return true;
  } catch (e) {
    return false;
  }
}
