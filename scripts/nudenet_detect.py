#!/usr/bin/env python3
import json
import os
import sys
import time

os.environ.setdefault("YOLO_VERBOSE", "False")
os.environ.setdefault("YOLO_CONFIG_DIR", os.path.join(os.path.dirname(__file__), "..", ".ultralytics"))

from ultralytics import YOLO


def run(model_path: str, images: list[str], conf: float = 0.25, iou: float = 0.45):
    t0 = time.perf_counter()
    model = YOLO(model_path, task="detect")
    load_ms = (time.perf_counter() - t0) * 1000.0

    out = {"model": model_path, "loadMs": load_ms, "results": []}
    for img in images:
        t1 = time.perf_counter()
        res = model.predict(img, conf=conf, iou=iou, verbose=False, imgsz=320)
        infer_ms = (time.perf_counter() - t1) * 1000.0
        r = res[0]
        boxes = r.boxes
        names = r.names
        dets = []
        if boxes is not None and len(boxes) > 0:
            xyxy = boxes.xyxy.cpu().tolist()
            cls = boxes.cls.cpu().tolist()
            scr = boxes.conf.cpu().tolist()
            for b, c, s in zip(xyxy, cls, scr):
                dets.append({
                    "label": names[int(c)],
                    "score": float(s),
                    "box": [round(v, 2) for v in b],
                })
        out["results"].append({
            "file": os.path.basename(img),
            "inferenceMs": infer_ms,
            "detections": dets,
        })
    return out


def main():
    payload = json.loads(sys.stdin.read())
    out = run(
        payload["model"],
        payload["images"],
        conf=float(payload.get("conf", 0.25)),
        iou=float(payload.get("iou", 0.45)),
    )
    sys.stdout.write(json.dumps(out))


if __name__ == "__main__":
    main()
