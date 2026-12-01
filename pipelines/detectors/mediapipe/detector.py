#! /usr/bin/env python
# -*- coding: utf-8 -*-

# Copyright 2021 Imperial College London (Pingchuan Ma)
# Apache 2.0  (http://www.apache.org/licenses/LICENSE-2.0)

import warnings
import torchvision
import mediapipe as mp
import os
import cv2
import numpy as np


class LandmarksDetector:
    def __init__(self):
        self.short_range_detector = self._create_detector("blaze_face_short_range.tflite")
        self.full_range_detector = self._create_detector("blaze_face_full_range.tflite")

    def _create_detector(self, model_filename):
        model_path = os.path.join(os.path.dirname(__file__), model_filename)
        options = mp.tasks.vision.FaceDetectorOptions(
            base_options=mp.tasks.BaseOptions(model_asset_path=model_path),
            running_mode=mp.tasks.vision.RunningMode.IMAGE,
            min_detection_confidence=0.5,
        )
        return mp.tasks.vision.FaceDetector.create_from_options(options)

    def __call__(self, filename):
        video_frames = torchvision.io.read_video(filename, pts_unit='sec')[0].numpy()
        landmarks = self.detect(video_frames, self.full_range_detector)
        if all(element is None for element in landmarks):
            landmarks = self.detect(video_frames, self.short_range_detector)
            assert any(l is not None for l in landmarks), "Cannot detect any frames in the video"
        return landmarks

    def detect(self, video_frames, detector):
        landmarks = []
        for frame in video_frames:
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=frame)
            detections = detector.detect(image).detections
            if not detections:
                landmarks.append(None)
                continue
            ih, iw, _ = frame.shape
            face = max(
                detections,
                key=lambda result: result.bounding_box.width * result.bounding_box.height,
            )
            if not face.keypoints or len(face.keypoints) < 4:
                landmarks.append(None)
                continue
            landmarks.append(np.array([
                [int(point.x * iw), int(point.y * ih)]
                for point in face.keypoints[:4]
            ]))
        return landmarks
