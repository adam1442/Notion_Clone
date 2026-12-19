import { NEW_RESX } from '@/features/resx/template';

/** DEMO ONLY (browser preview): a neutral + Persian resx pair in the WPF sample project, with one missing translation. */
const data = (n: string, v: string): string => `  <data name="${n}" xml:space="preserve">\r\n    <value>${v}</value>\r\n  </data>\r\n`;
const W = 'C:/Demo/WebShop/src/Shop.Wpf/Properties';
export const RESX_DEMO_FILES: Record<string, string> = {
  [`${W}/Strings.resx`]: NEW_RESX.replace('</root>', `${data('AppTitle', 'Shop')}${data('Save', 'Save changes')}${data('Cancel', 'Cancel')}${data('Greeting', 'Welcome back!')}</root>`),
  [`${W}/Strings.fa.resx`]: NEW_RESX.replace('</root>', `${data('AppTitle', 'فروشگاه')}${data('Save', 'ذخیره تغییرات')}${data('Cancel', 'انصراف')}</root>`),
};
