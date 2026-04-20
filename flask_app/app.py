from flask import Flask, request, jsonify
from flask_cors import CORS
import requests

app = Flask(__name__)
CORS(app)
collected = []

@app.route("/ingest", methods=["POST"])
def ingest():
    data = request.get_json()
    if data:
        collected.append(data)
    return jsonify({"ok": True}), 200

@app.route("/collected", methods=["GET"])
def get_collected():
    global collected
    result = collected.copy()
    collected.clear()
    return jsonify(result)


@app.route("/control", methods=["POST"])
def control():
    global collected
    collected.clear()
    resp = requests.post("http://sender:5001/start", json=request.get_json())
    return resp.content, resp.status_code

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)