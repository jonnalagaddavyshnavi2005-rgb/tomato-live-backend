const RIDER_ID = "76d29a1d-0755-4777-99d0-096453e8265f";

const API_URL = `http://localhost:3000/api/riders/${RIDER_ID}/location`;

let latitude = 17.0005;
let longitude = 82.2005;

async function sendLocation() {
  try {
    const response = await fetch(API_URL, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": "local-dev-key"
      },
      body: JSON.stringify({
        latitude,
        longitude
      })
    });

    const data = await response.json();

    if (!response.ok) {
      console.log("Error:", data);
      return;
    }

    console.log("Location sent:", latitude, longitude);

    // Simulate small movement.
    latitude += 0.0001;
    longitude += 0.0001;

  } catch (error) {
    console.log("Request failed:", error.message);
  }
}

// Send the first location immediately.
sendLocation();

// Send another location every 5 seconds.
setInterval(sendLocation, 5000);