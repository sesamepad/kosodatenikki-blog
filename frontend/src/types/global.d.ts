declare module "*.css" {
  const classes: { [key: string]: string };
  export default classes;
}
declare module "*.module.css" {
  const classes: { [key: string]: string };
  export default classes;
}
interface Window {
  CookieConsent?: {
    consent?: {
      given: string[];
    };
  };
  gtag?: (...args: unknown[]) => void;
}
