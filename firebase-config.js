// Firebase 콘솔 > 프로젝트 설정 > 내 앱(웹)에서 복사한 값을 아래 null 대신 붙여 넣는다.
// 이 값은 공개되어도 괜찮다. 실제 권한은 firestore.rules가 지킨다.
export const firebaseConfig = {
  apiKey: "AIzaSyDjXlA4d3z-LXq0e4u9iJeedi5DWb9-cq4",
  authDomain: "dopamine-apocalypse.firebaseapp.com",
  projectId: "dopamine-apocalypse",
  storageBucket: "dopamine-apocalypse.firebasestorage.app",
  messagingSenderId: "772841591171",
  appId: "1:772841591171:web:89ec3ab76f385b5c7fe6b6"
};
/* 예시:
export const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "dopamine-apocalypse.firebaseapp.com",
  projectId: "dopamine-apocalypse",
  storageBucket: "dopamine-apocalypse.appspot.com",
  messagingSenderId: "...",
  appId: "..."
};
*/

// 최고 관리자(소유자). 이 계정은 언제나 관리자이고, 다른 사람에게 관리자 권한을 줄 수 있다.
// firestore.rules 안의 주소와 같아야 한다.
export const OWNER_EMAIL = "flutoahead@gmail.com";
