// Prueba de carga con k6.
//   Local:   k6 run -e BASE_URL=http://localhost:8080 k8s/loadtest/k6.js
//   Azure:   scripts/load-test.sh  (corre k6 como Job dentro del clúster)
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = (__ENV.BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
const PEAK = Number(__ENV.PEAK_VUS || 60);

export const options = {
  insecureSkipTLSVerify: __ENV.INSECURE === 'true',
  setupTimeout: '60s',
  scenarios: {
    // Escenario principal: muchas redirecciones (la ruta crítica del sistema)
    redirects: {
      executor: 'ramping-vus',
      exec: 'redirects',
      startVUs: 0,
      stages: [
        { duration: '30s', target: Math.round(PEAK / 3) },
        { duration: '2m', target: PEAK },
        { duration: '1m', target: PEAK },
        { duration: '30s', target: 0 },
      ],
    },
    // Consultas de estadísticas en paralelo
    stats: {
      executor: 'constant-vus',
      exec: 'stats',
      vus: 5,
      duration: '4m',
    },
  },
  // Criterios de éxito alineados con los SLOs (docs/slos.md)
  thresholds: {
    'http_req_failed{scenario:redirects}': ['rate<0.005'],
    'http_req_duration{scenario:redirects}': ['p(95)<300'],
    'http_req_failed{scenario:stats}': ['rate<0.01'],
  },
};

export function setup() {
  const codes = [];
  for (let i = 0; i < 5; i += 1) {
    const res = http.post(
      `${BASE}/api/urls`,
      JSON.stringify({ url: `https://example.com/prueba-de-carga/${Date.now()}/${i}` }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    if (res.status === 201) codes.push(res.json('code'));
  }
  if (codes.length === 0) throw new Error(`No se pudo crear ninguna URL en ${BASE}`);
  return { codes };
}

export function redirects(data) {
  const code = data.codes[Math.floor(Math.random() * data.codes.length)];
  // redirects: 0 -> no seguir el 302 (no queremos cargar example.com)
  const res = http.get(`${BASE}/${code}`, { redirects: 0, tags: { name: 'GET /:code' } });
  check(res, { 'responde 302': (r) => r.status === 302 });
  sleep(0.1);
}

export function stats() {
  const res = http.get(`${BASE}/api/stats/top?limit=10`, { tags: { name: 'GET /api/stats/top' } });
  check(res, { 'responde 200': (r) => r.status === 200 });
  sleep(1);
}
