# Auth Testing Playbook (NOVA AI OS)

App supports TWO auth methods sharing one users collection (custom `user_id` field, `_id` always excluded):
1. JWT email/password: `access_token` (60 min) + `refresh_token` (7 days) httpOnly cookies, samesite=none, secure.
2. Emergent Google OAuth: `session_token` cookie backed by `user_sessions` collection (7-day expiry).
`get_current_user` accepts cookies first, then `Authorization: Bearer <token>` (JWT access token OR Google session_token).

## JWT flow test
```
curl -c cookies.txt -X POST {BASE}/api/auth/login -H "Content-Type: application/json" \
  -d '{"email":"tejaprakash931@gmail.com","password":"NovaAdmin@2026"}'
cat cookies.txt   # expect access_token + refresh_token
curl -b cookies.txt {BASE}/api/auth/me
```
Register: POST /api/auth/register {email, password, name}. Duplicate email → 409. Bad password → 401. 5 failed logins → 429 lockout (15 min) keyed by ip:email.

## Google session flow test (simulated)
```
mongosh --eval "
use('test_database');
var userId = 'test-user-' + Date.now();
var sessionToken = 'test_session_' + Date.now();
db.users.insertOne({user_id: userId, email: 'test.user.' + Date.now() + '@example.com', name: 'Test User', role: 'user', created_at: new Date().toISOString(), previous_login_at: null, last_login_at: null});
db.user_sessions.insertOne({user_id: userId, session_token: sessionToken, expires_at: new Date(Date.now() + 7*24*60*60*1000).toISOString(), created_at: new Date().toISOString()});
print('Session token: ' + sessionToken);
"
curl -H "Authorization: Bearer <SESSION_TOKEN>" {BASE}/api/auth/me
```
Browser: set cookie `session_token` (httpOnly, secure, sameSite None, path /) on app domain, then load /dashboard.

## MongoDB verification
```
db.users.findOne({role:'admin'}, {password_hash:1})   # bcrypt hash starts $2b$
db.users.getIndexes()  # unique index on email
```

## Frontend flow
- /auth page: tabs SIGN IN / CREATE ACCOUNT + "Continue with Google" (redirects to auth.emergentagent.com — do not follow in automated tests; use simulated session instead).
- OAuth callback: URL fragment #session_id=... handled by AuthCallback (useLocation().hash check in AppRouter) → POST /api/auth/session → /dashboard.
- ProtectedRoute: /dashboard redirects to /auth when unauthenticated.

## Checklist
- [ ] /api/auth/me returns user (both token types)
- [ ] Dashboard loads for authed user, redirects to /auth for guests
- [ ] All user queries use {"_id": 0}
- [ ] Cleanup: db.users.deleteMany({email:/test\.user\./}); db.user_sessions.deleteMany({session_token:/test_session/});
