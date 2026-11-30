export const environment = {
  production: false,
  firebase: {
    apiKey: "AIzaSyAjuXxNqLAAYZnBoDQouRMtVu5ZUxFqRoE",
    authDomain: "portafacill.firebaseapp.com",
    projectId: "portafacill",
    storageBucket: "portafacill.appspot.com",
    messagingSenderId: "1081988930564",
    appId: "1:1081988930564:web:7c5a7f3b8e2d4f3b8e2d4f"
  },
  functions: {
    // Região da Cloud Function (ajuste se o deploy for em outra região).
    region: "us-central1",
    name: "entrarComoPorteiro"
  }
};
