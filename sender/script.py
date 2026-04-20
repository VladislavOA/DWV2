import time
import pandas as pd
import requests
import threading
import os
from flask import Flask, request, jsonify

app = Flask(__name__)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
df = pd.read_csv(os.path.join(BASE_DIR, 'ip_addresses.csv'))


stop_event = threading.Event()
current_thread = None


def send_packet(json_data):
    try:
        requests.post("http://flask-app:5000/ingest", json=json_data, timeout=2)
    except Exception:
        pass


def playback_loop(start_offset, speed):
    first_ts = df["Timestamp"].iloc[0]
    start_data_time = first_ts + start_offset

    future_rows = df[df['Timestamp'] >= start_data_time]

    start_wall_time = time.time()

    for _, row in future_rows.iterrows():
        if stop_event.is_set():
            return

        expected_elapsed = (row.Timestamp - start_data_time) / speed

        actual_elapsed = time.time() - start_wall_time

        wait_time = expected_elapsed - actual_elapsed

        if wait_time > 0:
            chunks = int(wait_time / 0.1)
            for _ in range(chunks):
                if stop_event.is_set():
                    return
                time.sleep(0.1)

            remainder = wait_time % 0.1
            if not stop_event.is_set() and remainder > 0:
                time.sleep(remainder)

        if stop_event.is_set():
            return

        send_packet(row.to_dict())


@app.route("/start", methods=["POST"])
def start():
    global stop_event, current_thread

    stop_event.set()
    if current_thread is not None and current_thread.is_alive():
        current_thread.join(timeout=2)

    data = request.get_json() or {}
    ts = data.get("start_timestamp", -1)
    sp = data.get("speed", 1)

    if ts == -1:
        return jsonify({"status": "stopped"}), 200

    stop_event.clear()
    current_thread = threading.Thread(target=playback_loop, args=(ts, sp))
    current_thread.start()

    return jsonify({"status": "started"}), 200


if __name__ == '__main__':
    app.run(host="0.0.0.0", port=5001)