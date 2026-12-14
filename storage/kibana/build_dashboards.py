"""Generates dashboards.ndjson: the LogPilot data views, Lens panels and 3 dashboards.

Lens saved objects are verbose JSON, so they are built here from small helpers instead of
hand-edited. Run `python storage/kibana/build_dashboards.py`, then `kibana-init` (or setup.sh)
imports the file with overwrite=true. Same metrics as the copilot web app's dashboard pages.
"""
import json
from pathlib import Path

OUT = Path(__file__).with_name("dashboards.ndjson")
MIG = {"coreMigrationVersion": "8.8.0"}
ERR = 'level : ("ERROR" or "FATAL")'

# ------------------------------------------------------------------ data views
FRESH = ("if (doc['shipped_at'].size() == 0 || doc['ingested_at'].size() == 0) return; "
         "emit((doc['ingested_at'].value.toInstant().toEpochMilli() - "
         "doc['shipped_at'].value.toInstant().toEpochMilli()) / 1000.0);")
SECS = ("if (doc['{a}'].size() == 0 || doc['{b}'].size() == 0) return; "
        "emit((doc['{b}'].value.toInstant().toEpochMilli() - doc['{a}'].value.toInstant().toEpochMilli()) / 1000.0);")


def data_view(id, title, name, time, runtime=None):
    attrs = {"title": title, "name": name, "timeFieldName": time}
    if runtime:
        attrs["runtimeFieldMap"] = json.dumps({k: {"type": "double", "script": {"source": v}} for k, v in runtime.items()})
    return {"type": "index-pattern", "id": id, "attributes": attrs, "references": [], **MIG,
            "typeMigrationVersion": "8.0.0"}


VIEWS = [
    data_view("logpilot-logs", "logs-*", "LogPilot logs", "@timestamp", {"freshness_s": FRESH}),
    data_view("logpilot-incidents", "incidents", "LogPilot incidents", "opened_at", {
        "detect_s": SECS.format(a="started_at", b="opened_at"),
        "duration_s": SECS.format(a="started_at", b="ended_at")}),
    data_view("logpilot-windows", "metrics-windows", "LogPilot detector windows", "window_start"),
    data_view("logpilot-copilot", "copilot-metrics", "LogPilot copilot answers", "@timestamp"),
]


# ------------------------------------------------------------------ Lens columns
def count(label, kql=None):
    c = {"label": label, "dataType": "number", "operationType": "count", "sourceField": "___records___",
         "isBucketed": False, "scale": "ratio", "customLabel": True}
    if kql:
        c["filter"] = {"query": kql, "language": "kuery"}
    return c


def metric(op, field, label, **params):
    c = {"label": label, "dataType": "number", "operationType": op, "sourceField": field, "isBucketed": False,
         "scale": "ratio", "customLabel": True}
    if params:
        c["params"] = params
    return c


def fmt(c, id="number", decimals=1, suffix=None):
    p = {"decimals": decimals}
    if suffix:
        p["suffix"] = suffix
    c.setdefault("params", {})["format"] = {"id": id, "params": p}
    return c


def time(field="@timestamp", interval="auto"):
    return {"label": "Time", "dataType": "date", "operationType": "date_histogram", "sourceField": field,
            "isBucketed": True, "scale": "interval", "params": {"interval": interval}}


def terms(field, label, order_col, size=10):
    return {"label": label, "dataType": "string", "operationType": "terms", "sourceField": field, "isBucketed": True,
            "scale": "ordinal", "customLabel": True,
            "params": {"size": size, "orderBy": {"type": "column", "columnId": order_col}, "orderDirection": "desc",
                       "otherBucket": False, "missingBucket": False}}


def counter_rate(cid, field, label):
    """Per-second rate of a monotonically increasing counter (Logstash events)."""
    return {f"{cid}m": metric("max", field, f"max {field}"),
            cid: {"label": label, "dataType": "number", "operationType": "counter_rate", "isBucketed": False,
                  "scale": "ratio", "references": [f"{cid}m"], "timeScale": "s", "customLabel": True}}


def ratio(cid, label, num_kql, den_kql=None, percent=True):
    """Lens formula count(kql=num)/count(kql=den), with the helper columns Lens itself stores."""
    num_kql_f = num_kql.replace("'", "\\'")
    den = f"count(kql='{den_kql}')" if den_kql else "count()"
    text = f"count(kql='{num_kql_f}') / {den}"
    a, b, m = f"{cid}X0", f"{cid}X1", f"{cid}X2"
    part = lambda c: {**c, "label": f"Part of {label}"}
    return {
        cid: {"label": label, "dataType": "number", "operationType": "formula", "isBucketed": False, "scale": "ratio",
              "customLabel": True, "references": [m],
              "params": {"formula": text, "isFormulaBroken": False,
                         "format": {"id": "percent" if percent else "number", "params": {"decimals": 1}}}},
        a: part(count("", num_kql)),
        b: part(count("", den_kql)),
        m: {"label": f"Part of {label}", "dataType": "number", "operationType": "math", "isBucketed": False,
            "scale": "ratio", "customLabel": True, "references": [a, b],
            "params": {"tinymathAst": {"type": "function", "name": "divide", "args": [a, b],
                                       "location": {"min": 0, "max": len(text)}, "text": text}}},
    }


# ------------------------------------------------------------------ Lens objects
def lens(id, title, view, vis_type, columns, order, visualization, query=""):
    return {"type": "lens", "id": id, "attributes": {
        "title": title, "visualizationType": vis_type,
        "state": {"datasourceStates": {"formBased": {"layers": {"l1": {
            "columns": columns, "columnOrder": order, "incompleteColumns": {}}}}},
            "visualization": visualization, "query": {"query": query, "language": "kuery"}, "filters": []}},
        "references": [{"type": "index-pattern", "id": view, "name": "indexpattern-datasource-layer-l1"}],
        **MIG, "typeMigrationVersion": "8.9.0"}


def kpi(id, title, view, columns, acc, query="", color=None):
    vis = {"layerId": "l1", "layerType": "data", "metricAccessor": acc}
    if color:
        vis["color"] = color
    return lens(id, title, view, "lnsMetric", columns, list(columns), vis, query)


def xy(id, title, view, columns, x, ys, split=None, series="line", query="", legend="right", colors=None):
    layer = {"layerId": "l1", "layerType": "data", "seriesType": series, "xAccessor": x, "accessors": ys}
    if split:
        layer["splitAccessor"] = split
    if colors:
        layer["yConfig"] = [{"forAccessor": a, "color": c} for a, c in zip(ys, colors)]
    order = ([split] if split else []) + [x] + [c for c in columns if c not in (x, split)]
    vis = {"legend": {"isVisible": True, "position": legend, "showSingleSeries": False}, "preferredSeriesType": series,
           "layers": [layer], "valueLabels": "hide", "fittingFunction": "Linear", "curveType": "CURVE_MONOTONE_X",
           "gridlinesVisibilitySettings": {"x": False, "yLeft": True}, "axisTitlesVisibilitySettings":
               {"x": False, "yLeft": False, "yRight": False}}
    return lens(id, title, view, "lnsXY", columns, order, vis, query)


def hbar(id, title, view, columns, x, y, query="", color="#3ddc84"):
    """Horizontal bar ranking: x is the terms column, y the value."""
    return xy(id, title, view, columns, x, [y], series="bar_horizontal", query=query, colors=[color])


def table(id, title, view, columns, rows, metrics, query="", sort=None):
    vis = {"layerId": "l1", "layerType": "data",
           "columns": [{"columnId": c} for c in rows + metrics]}
    if sort:
        vis["sorting"] = {"columnId": sort, "direction": "desc"}
    return lens(id, title, view, "lnsDatatable", columns, rows + metrics + [c for c in columns if c not in rows + metrics],
                vis, query)


GREEN, RED, WHITE, BLUE = "#3ddc84", "#e7664c", "#d3dae6", "#338ced"
SERVICES = {"api-gateway": "#338ced", "payments": "#e24d8b", "orders": "#00a888", "inventory": "#d28e05"}
LEVELS = {"INFO": "#2f5a46", "WARN": "#f2a600", "ERROR": "#ef4444", "FATAL": "#a21caf"}
L = "logpilot-logs"
I = "logpilot-incidents"
W = "logpilot-windows"
C = "logpilot-copilot"
M = "metricbeat-*"

PANELS = [
    # -------- overview / system health
    kpi("lp-events", "Log lines", L, {"c": count("Log lines")}, "c"),
    kpi("lp-error-rate", "Error rate", L, ratio("r", "Error rate", ERR), "r"),
    kpi("lp-open-incidents", "Open incidents", I, {"c": count("Open incidents")}, "c",
        query='status.keyword : "open"'),
    kpi("lp-p95-latency", "p95 request latency", L,
        {"p": fmt(metric("percentile", "latency_ms", "p95 latency", percentile=95), suffix=" ms", decimals=0)}, "p"),
    xy("logpilot-shop-errors", "Errors per service", L,
       {"t": time(), **{s: count(s, f'service : "{s}"') for s in SERVICES}}, "t", list(SERVICES),
       colors=list(SERVICES.values()), query=ERR),
    table("lp-spiking", "What's spiking (detector windows)", W,
          {"s": terms("service", "Service", "z", 10), "tp": terms("template", "Template", "z", 10),
           "z": fmt(metric("max", "zscore", "max z-score")), "n": metric("max", "count", "lines/min"),
           "b": fmt(metric("average", "baseline_mean", "usual/min"))},
          ["s", "tp"], ["z", "n", "b"], query="zscore >= 3", sort="z"),
    xy("lp-levels", "Log level mix", L,
       {"t": time(), **{lv: count(lv, f'level : "{lv}"') for lv in LEVELS}}, "t", list(LEVELS),
       colors=list(LEVELS.values()), series="bar_percentage_stacked"),
    xy("lp-latency", "Request latency (api-gateway)", L,
       {"t": time(), "p50": fmt(metric("percentile", "latency_ms", "p50", percentile=50), decimals=0, suffix=" ms"),
        "p95": fmt(metric("percentile", "latency_ms", "p95", percentile=95), decimals=0, suffix=" ms")},
       "t", ["p50", "p95"], colors=[GREEN, WHITE]),
    table("lp-service-health", "Service health", L,
          {"s": terms("service", "Service", "n", 10), "n": count("Lines"), "e": count("Errors", ERR),
           **ratio("r", "Error rate", ERR)},
          ["s"], ["n", "e", "r"], sort="r"),
    xy("logpilot-volume-per-source", "Log volume per source", L,
       {"t": time(), "s": terms("source", "Source", "c", 10), "c": count("Log lines")}, "t", ["c"], split="s",
       series="bar_stacked"),

    # -------- incidents
    kpi("lp-inc-total", "Incidents", I, {"c": count("Incidents")}, "c"),
    kpi("lp-inc-detect", "Mean time to detect", I,
        {"a": fmt(metric("average", "detect_s", "Mean time to detect"), decimals=0, suffix=" s")}, "a"),
    kpi("lp-inc-duration", "Mean duration", I,
        {"a": fmt(metric("average", "duration_s", "Mean duration"), decimals=0, suffix=" s")}, "a"),
    xy("lp-inc-over-time", "Incidents over time, by origin", I,
       {"t": time("opened_at"), "o": terms("origin.keyword", "Origin", "c", 8), "c": count("Incidents")}, "t", ["c"],
       split="o", series="bar_stacked"),
    hbar("lp-inc-origin", "Where incidents start", I,
         {"o": terms("origin.keyword", "Origin", "c", 8), "c": count("Incidents")}, "o", "c"),
    hbar("lp-inc-rules", "Detection rules fired", I,
         {"r": terms("rules.keyword", "Rule", "c", 8), "c": count("Incidents")}, "r", "c"),

    # -------- pipeline
    kpi("lp-fresh-avg", "Freshness (avg)", L,
        {"a": fmt(metric("average", "freshness_s", "Freshness avg"), decimals=2, suffix=" s")}, "a"),
    kpi("lp-fresh-p95", "Freshness (p95)", L,
        {"p": fmt(metric("percentile", "freshness_s", "Freshness p95", percentile=95), decimals=2, suffix=" s")}, "p"),
    kpi("lp-cache-rate", "Copilot cache hit rate", C, ratio("r", "Cache hit rate", "cache_hit : true"), "r"),
    kpi("lp-answer-ms", "Copilot answer time (fresh)", C,
        {"a": fmt(metric("average", "latency_ms", "Answer time"), decimals=0, suffix=" ms")}, "a",
        query="cache_hit : false"),
    xy("lp-indexed", "Documents indexed per minute", L,
       {"t": time("ingested_at", "1m"), "c": count("Indexed")}, "t", ["c"], series="area", colors=[GREEN]),
    xy("lp-freshness", "Freshness: Filebeat read → searchable", L,
       {"t": time(), "a": fmt(metric("average", "freshness_s", "avg"), decimals=2, suffix=" s"),
        "p": fmt(metric("percentile", "freshness_s", "p95", percentile=95), decimals=2, suffix=" s")},
       "t", ["a", "p"], colors=[GREEN, WHITE]),
    xy("lp-kafka-lag", "Kafka consumer lag (worst partition)", M,
       {"t": time(), "g": terms("kafka.consumergroup.id", "Consumer group", "m", 8),
        "m": metric("max", "kafka.consumergroup.consumer_lag", "Lag")}, "t", ["m"], split="g",
       query='event.dataset : "kafka.consumergroup" and kafka.consumergroup.offset >= 0'),
    xy("lp-logstash-rate", "Logstash events / s", M,
       {"t": time(), **counter_rate("i", "logstash.node.stats.events.in", "in"),
        **counter_rate("o", "logstash.node.stats.events.out", "out")}, "t", ["i", "o"], colors=[BLUE, GREEN],
       query='event.dataset : "logstash.node.stats"'),
    hbar("lp-cpu", "Container CPU (1.0 = one core)", M,
         {"n": terms("container.name", "Container", "c", 16), "c": fmt(metric("average", "docker.cpu.total.pct", "CPU"), decimals=2)},
         "n", "c", query='event.dataset : "docker.cpu"'),
    hbar("lp-mem", "Container memory", M,
         {"n": terms("container.name", "Container", "c", 16),
          "c": fmt(metric("average", "docker.memory.usage.total", "Memory"), id="bytes", decimals=0)},
         "n", "c", query='event.dataset : "docker.memory"', color=BLUE),
    xy("lp-answer-time", "Copilot answer time", C,
       {"t": time(), "k": terms("cache_hit", "Cached", "a", 2),
        "a": fmt(metric("average", "latency_ms", "Answer time"), decimals=0, suffix=" ms")}, "t", ["a"], split="k",
       series="bar"),
]


INCIDENT_LIST = {
    "type": "search", "id": "logpilot-incident-list",
    "attributes": {"title": "Incidents", "columns": ["incident_id", "status", "origin", "services", "rules",
                                                     "anomaly_count", "started_at", "ended_at"],
                   "sort": [["opened_at", "desc"]], "kibanaSavedObjectMeta": {"searchSourceJSON": json.dumps(
                       {"query": {"query": "", "language": "kuery"}, "filter": [],
                        "indexRefName": "kibanaSavedObjectMeta.searchSourceJSON.index"})}},
    "references": [{"type": "index-pattern", "id": I, "name": "kibanaSavedObjectMeta.searchSourceJSON.index"}],
    **MIG, "typeMigrationVersion": "8.0.0"}


def dashboard(id, title, description, rows, time_from="now-1h"):
    """rows: list of rows, each a list of (object id, width, height); widths sum to 48."""
    panels, refs, y = [], [], 0
    for row in rows:
        x = 0
        for obj, w, h in row:
            p = f"p{len(panels) + 1}"
            kind = "search" if obj == "logpilot-incident-list" else "lens"
            cfg = {"hidePanelTitles": True} if h <= 7 else {}  # KPI tiles: the metric shows its own title
            panels.append({"type": kind, "panelIndex": p, "gridData": {"x": x, "y": y, "w": w, "h": h, "i": p},
                           "embeddableConfig": cfg, "panelRefName": f"panel_{p}"})
            refs.append({"type": kind, "id": obj, "name": f"{p}:panel_{p}"})
            x += w
        assert x == 48, f"{id}: row widths {x}"
        y += max(h for _, _, h in row)
    return {"type": "dashboard", "id": id, "attributes": {
        "title": title, "description": description, "panelsJSON": json.dumps(panels),
        "optionsJSON": json.dumps({"useMargins": True, "syncColors": True, "syncCursor": True, "syncTooltips": True,
                                   "hidePanelTitles": False}),
        "timeRestore": True, "timeFrom": time_from, "timeTo": "now",
        "refreshInterval": {"pause": False, "value": 10000},
        "kibanaSavedObjectMeta": {"searchSourceJSON": json.dumps({"query": {"query": "", "language": "kuery"},
                                                                  "filter": []})}},
        "references": refs, **MIG, "typeMigrationVersion": "8.9.0"}


DASHBOARDS = [
    dashboard("logpilot-system-health", "LogPilot — Overview", "Is the shop healthy? Errors, levels, latency, spikes.", [
        [("lp-events", 12, 7), ("lp-error-rate", 12, 7), ("lp-open-incidents", 12, 7), ("lp-p95-latency", 12, 7)],
        [("logpilot-shop-errors", 30, 15), ("lp-spiking", 18, 15)],
        [("lp-levels", 24, 12), ("lp-latency", 24, 12)],
        [("lp-service-health", 24, 12), ("logpilot-volume-per-source", 24, 12)],
    ]),
    dashboard("logpilot-incidents-dashboard", "LogPilot — Incidents", "Incidents opened by the detector, and the errors around them.", [
        [("lp-open-incidents", 12, 7), ("lp-inc-total", 12, 7), ("lp-inc-detect", 12, 7), ("lp-inc-duration", 12, 7)],
        [("logpilot-incident-list", 48, 14)],
        [("lp-inc-over-time", 24, 12), ("lp-inc-origin", 12, 12), ("lp-inc-rules", 12, 12)],
        [("logpilot-shop-errors", 48, 13)],
    ], time_from="now-24h"),
    dashboard("logpilot-pipeline-health", "LogPilot — Pipeline health", "Throughput, freshness, Kafka backlog, resources, copilot speed.", [
        [("lp-fresh-avg", 12, 7), ("lp-fresh-p95", 12, 7), ("lp-cache-rate", 12, 7), ("lp-answer-ms", 12, 7)],
        [("lp-indexed", 24, 12), ("lp-freshness", 24, 12)],
        [("lp-kafka-lag", 24, 12), ("lp-logstash-rate", 24, 12)],
        [("lp-cpu", 18, 14), ("lp-mem", 18, 14), ("lp-answer-time", 12, 14)],
    ]),
]

if __name__ == "__main__":
    objs = VIEWS + PANELS + [INCIDENT_LIST] + DASHBOARDS
    OUT.write_text("".join(json.dumps(o, ensure_ascii=False) + "\n" for o in objs), encoding="utf-8")
    print(f"{len(objs)} objects -> {OUT}")
