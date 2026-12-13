/** Small curated set, bundled locally (no network, no 3rd-party picker). */
export type EmojiCategoryId =
  'smileys' | 'nature' | 'food' | 'activity' | 'travel' | 'objects' | 'symbols';

export interface EmojiCategory {
  id: EmojiCategoryId;
  emojis: readonly string[];
}

const split = (text: string): string[] => text.trim().split(/\s+/);

export const EMOJI_CATEGORIES: readonly EmojiCategory[] = [
  {
    id: 'smileys',
    emojis: split('😀 😄 😁 😅 😂 🙂 😉 😊 😍 🤩 😎 🤔 🫡 😴 🥳 😇 🤗 😌 🥹 😮 🤯 😬 🙃 🤓'),
  },
  {
    id: 'nature',
    emojis: split('🌱 🌿 🍀 🌸 🌼 🌻 🌹 🌳 🌵 🍁 🌍 🌙 ⭐ ☀️ ⛅ 🌈 ❄️ 🔥 💧 🌊 🐶 🐱 🦊 🦋'),
  },
  {
    id: 'food',
    emojis: split('🍎 🍊 🍋 🍉 🍇 🍓 🍒 🥑 🌶️ 🥕 🍞 🧀 🍕 🍔 🍜 🍣 🍰 🍪 ☕ 🍵 🥤 🍷 🍯 🥜'),
  },
  {
    id: 'activity',
    emojis: split('⚽ 🏀 🎾 🏐 🏊 🚴 🧘 🏋️ 🎯 🎮 🎲 🎨 🎬 🎤 🎧 🎸 🎹 🎻 🏆 🥇 🎁 🎉 🧩 ♟️'),
  },
  {
    id: 'travel',
    emojis: split('🚗 🚕 🚌 🚆 ✈️ 🚀 🚲 ⛵ 🏠 🏢 🏫 🏥 🏛️ 🕌 ⛰️ 🏖️ 🏕️ 🗺️ 🧭 🌆 🌃 🗼 🛣️ 📍'),
  },
  {
    id: 'objects',
    emojis: split('📚 📖 📝 ✏️ 📌 📎 📁 📂 🗂️ 📅 📆 💡 🔑 🔒 💻 📱 ⌨️ 🖥️ 📷 🔧 🧰 💰 📦 🧪'),
  },
  {
    id: 'symbols',
    emojis: split('✅ ❌ ⚠️ ❗ ❓ 💯 ❤️ 🧡 💛 💚 💙 💜 🖤 ✨ ⚡ 🔔 🔖 🏷️ ➕ ➖ ♻️ 🚩 👍 🙏'),
  },
];
