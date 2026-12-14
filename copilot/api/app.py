import os
import sys
from uuid import uuid4

import dashboard
from chat import ask_question, recent_incidents
from flask import Flask, Response, jsonify, request
from flask_cors import CORS

app = Flask(__name__, static_folder="../frontend/build", static_url_path="/")
CORS(app)
app.logger.setLevel("INFO")  # LogPilot: answer / cache-hit timings in `docker logs logpilot-copilot`


@app.route("/")
def api_index():
    return app.send_static_file("index.html")


@app.route("/api/chat", methods=["POST"])
def api_chat():
    request_json = request.get_json()
    question = request_json.get("question")
    if question is None:
        return jsonify({"msg": "Missing question from request JSON"}), 400

    session_id = request.args.get("session_id", str(uuid4()))
    return Response(ask_question(question, session_id), mimetype="text/event-stream")


@app.route("/api/incidents")
def api_incidents():
    return jsonify(recent_incidents())


@app.route("/api/config")
def api_config():
    """Public Kibana URL for the UI's "Open in Kibana" links."""
    return jsonify({"kibana": os.getenv("KIBANA_PUBLIC_URL", "http://localhost:5601")})


@app.route("/api/dash/<page>")
def api_dash(page):
    """Overview, Incidents and Pipeline pages; ?minutes= (or ?hours= for incidents) sets the range."""
    if page == "overview":
        return jsonify(dashboard.overview(int(request.args.get("minutes", 60))))
    if page == "incidents":
        return jsonify(dashboard.incidents(int(request.args.get("hours", 24))))
    if page == "pipeline":
        return jsonify(dashboard.pipeline(int(request.args.get("minutes", 60))))
    return jsonify({"msg": f"unknown page {page}"}), 404


@app.cli.command()
def create_index():
    """Create or re-create the Elasticsearch index."""
    basedir = os.path.abspath(os.path.dirname(__file__))
    sys.path.append(f"{basedir}/../")

    from data import index_data

    index_data.main()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=4000, debug=False)
