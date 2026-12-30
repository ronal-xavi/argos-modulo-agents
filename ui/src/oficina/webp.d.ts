/** Las imágenes se incrustan en main.js como data URL (ver «loader» en angular.json). */
declare module "*.webp" {
  const url: string;
  export default url;
}
