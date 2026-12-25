
const { performance } = require("node:perf_hooks");

const BASE_URL = "http://localhost:3000";
const API_KEY = "local-dev-key";

const TOTAL_REQUESTS = 200;
const CONCURRENCY = 20;

async function runTest() {
  const responseTimes = [];
  let successful = 0;
  let failed = 0;
  let completed = 0;
  let nextRequest = 0;

  const startTime = performance.now();

  async function sendRequest() {
    const requestStart = performance.now();

    try {
      const response = await fetch(`${BASE_URL}/health`, {
        method: "GET",
        headers: {
          "x-api-key": API_KEY
        }
      });

      const duration = performance.now() - requestStart;

      if (response.status === 200) {
        successful++;
        responseTimes.push(duration);
      } else {
        failed++;
        console.log(`Request failed: HTTP ${response.status}`);
      }
    } catch (error) {
      failed++;
      console.log("Request error:", error.message);
    }

    completed++;

    if (completed % 50 === 0) {
      console.log(`Completed ${completed}/${TOTAL_REQUESTS} requests`);
    }
  }

  async function worker() {
    while (true) {
      // Reserve a unique request number before awaiting.
      const requestNumber = nextRequest++;

      if (requestNumber >= TOTAL_REQUESTS) {
        break;
      }

      await sendRequest();
    }
  }

  const workers = Array.from(
    { length: CONCURRENCY },
    () => worker()
  );

  await Promise.all(workers);

  const totalTime = (performance.now() - startTime) / 1000;

  responseTimes.sort((a, b) => a - b);

  const average = responseTimes.length
    ? responseTimes.reduce((sum, value) => sum + value, 0) /
      responseTimes.length
    : 0;

  const percentile = (p) => {
    if (!responseTimes.length) return 0;

    return responseTimes[
      Math.ceil((p / 100) * responseTimes.length) - 1
    ];
  };

  console.log("\n========== PERFORMANCE TEST RESULTS ==========");
  console.log(`Total requests:       ${TOTAL_REQUESTS}`);
  console.log(`Concurrent requests:  ${CONCURRENCY}`);
  console.log(`Completed:            ${completed}`);
  console.log(`Successful:           ${successful}`);
  console.log(`Failed:               ${failed}`);
  console.log(`Total time:           ${totalTime.toFixed(2)} seconds`);
  console.log(`Requests per second:  ${(completed / totalTime).toFixed(2)}`);
  console.log(`Average response:     ${average.toFixed(2)} ms`);
  console.log(`P50 response:         ${percentile(50).toFixed(2)} ms`);
  console.log(`P95 response:         ${percentile(95).toFixed(2)} ms`);
  console.log(`Maximum response:     ${(responseTimes.at(-1) || 0).toFixed(2)} ms`);
  console.log("================================================");
}

runTest().catch(console.error);
