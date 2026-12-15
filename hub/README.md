# Stremio Enhanced Plugin & Theme Hub

ارفع أي بلوقن أو ثيم هنا وراح يظهر تلقائياً لكل المستخدمين داخل **Stremio Enhanced → Settings → Marketplace** خلال ~10 ثواني بدون ما تحتاج تعيد بناء البرنامج!

## كيف تضيف بلوقن جديد (`.plugin.js`)؟
1. ادخل مجلد `hub/plugins/` وارفع ملفك باسم ينتهي بـ `.plugin.js` (مثال: `MyPlugin.plugin.js`).
2. حط في أعلى الملف الترويسة التالية:
```js
/**
 * @name اسم البلوقن
 * @description وصف مختصر للبلوقن
 * @version 1.0.0
 * @author iiMBdr
 * @default false
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/main/hub/plugins/MyPlugin.plugin.js
 */
```
   * لو خليت `@default true`: البلوقن **يتثبّت ويتفعّل تلقائياً** عند كل مستخدم أول ما يفتح ستريمو!
   * كل ما ترفع تحديث للبلوقن، بس زوّد رقم `@version` (مثلاً `1.0.1`) وبيتحدث تلقائياً عند الكل.

## كيف تضيف ثيم جديد (`.theme.css`)؟
1. ادخل مجلد `hub/themes/` وارفع ملفك باسم ينتهي بـ `.theme.css`.
2. حط نفس الترويسة بأعلى الملف (`@name`, `@description`, `@version`, `@author`).

> ملاحظة: وورك فلو `Update Plugin & Theme Hub Registry` يحدّث `hub/registry.json` تلقائياً أول ما ترفع أي ملف في `hub/plugins/` أو `hub/themes/`.
