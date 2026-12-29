import React, { useState, useEffect, useRef } from 'react';
import { GoogleVerification } from '../components/auth/GoogleVerification';
import { useSearchParams } from 'react-router-dom';
import Webcam from 'react-webcam';
import confetti from 'canvas-confetti';
import { useTheme } from '../context/ThemeContext';
import {
  BlinkDetector,
  loadFaceApiModels,
  generateFaceDescriptor,
  detectFaceWithLandmarks,
  captureEnrollmentDescriptor,
  calculateFaceDistance,
  calculateConfidencePct,
  extractLandmarkPoints,
  type EnrollmentProgress
} from '../utils/faceRecognition';
import { enrollPlatformBiometrics, verifyPlatformBiometrics } from '../utils/webauthnBiometrics';
import { calculateDistance, waitForAccurateLocation } from '../utils/gps';
import {
  QrCode, MapPin, ScanFace, Eye, CheckCircle2, AlertTriangle,
  Sparkles, Fingerprint, RefreshCw, ArrowRight, User,
  Search, BarChart3, GraduationCap, Calendar, Clock, BookOpen,
  AlertCircle, Sun, Moon, Check, UserCheck, Camera
} from 'lucide-react';

/**
 * Safe JSON parser to prevent 'Unexpected end of JSON input' errors
 */
async function safeJson(resp: Response): Promise<any> {
  try {
    const text = await resp.text();
    if (!text || text.trim() === '') return {};
    return JSON.parse(text);
  } catch (e) {
    return {};
  }
}


export const PublicCheckin: React.FC<{ sessionToken?: string; studentTicket?: string; onMarked?: () => void }> = ({ sessionToken, studentTicket, onMarked }) => {
  const [searchParams] = useSearchParams();
  const { theme, toggleTheme } = useTheme();

  // Mode: 'checkin' | 'check_attendance'
  const [mode, setMode] = useState<'checkin' | 'check_attendance'>('checkin');

  // Session Token from URL query param (?token=UUID)
  const token = sessionToken ?? searchParams.get('token');

  // Checkin Flow Steps:
  // 'validating_session' | 'hall_ticket_input' | 'first_time_enrollment' | 'location_check' | 'camera_scan' | 'verifying' | 'success' | 'error' | 'location_error'
  const [step, setStep] = useState<string>('validating_session');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [sessionData, setSessionData] = useState<any>(null);
  const [geofenceData, setGeofenceData] = useState<any>(null);

  // Form Inputs
  const [hallTicket, setHallTicket] = useState<string>((studentTicket ?? '').trim().toUpperCase());

  useEffect(() => {
    if (studentTicket && studentTicket.trim()) {
      setHallTicket(studentTicket.trim().toUpperCase());
    }
  }, [studentTicket]);
  const [studentName, setStudentName] = useState<string>('');
  const [studentBranch, setStudentBranch] = useState<string>('CSE');
  const [hallTicketError, setHallTicketError] = useState<string>('');

  // First-Time Enrollment state
  const [enrollStep, setEnrollStep] = useState<'google' | 'face' | 'fingerprint' | 'done'>('google');
  const [enrolledFaceDescriptor, setEnrolledFaceDescriptor] = useState<number[] | null>(null);
  const [enrolledBioCredentialId, setEnrolledBioCredentialId] = useState<string | null>(null);
  const [isCapturingFace, setIsCapturingFace] = useState<boolean>(false);
  const [isEnrollmentCameraReady, setIsEnrollmentCameraReady] = useState<boolean>(false);
  const [enrollProgress, setEnrollProgress] = useState<EnrollmentProgress>({
    framesCollected: 0, totalFrames: 8, pct: 0, status: 'scanning', message: 'Get ready — center your face'
  });
  const enrollmentStartedRef = useRef<boolean>(false);

  const [enrollmentToken, setEnrollmentToken] = useState('');
  const [googleError, setGoogleError] = useState('');
  const [verifyingGoogle, setVerifyingGoogle] = useState(false);

  // Geolocation
  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);

  // Camera & Face AI State
  const webcamRef = useRef<Webcam>(null);
  const [isModelLoading, setIsModelLoading] = useState<boolean>(true);
  const [modelLoadFailed, setModelLoadFailed] = useState(false);
  const [modelLoadAttempt, setModelLoadAttempt] = useState(0);
  const [livenessStatus, setLivenessStatus] = useState<string>('Position your face inside the frame');
  const [blinkDetected, setBlinkDetected] = useState<boolean>(false);
  const [blinkProgress, setBlinkProgress] = useState<number>(0);
  const [faceDetectedInFrame, setFaceDetectedInFrame] = useState<boolean>(false);
  const [multipleFacesDetected, setMultipleFacesDetected] = useState<boolean>(false);
  const [detectedFaceCount, setDetectedFaceCount] = useState<number>(0);
  const [lastDetectedDescriptor, setLastDetectedDescriptor] = useState<number[] | null>(null);
  const [verifiedRecord, setVerifiedRecord] = useState<any>(null);
  const [blinkAlertNotice, setBlinkAlertNotice] = useState<string | null>(null);
  const [isShakeActive, setIsShakeActive] = useState<boolean>(false);
  const [scanAttempts, setScanAttempts] = useState<number>(0);
  const [liveMatchStatus, setLiveMatchStatus] = useState<{
    isMatch: boolean;
    distance: number;
    confidencePct: number;
    checked: boolean;
  }>({ isMatch: false, distance: 1, confidencePct: 0, checked: false });

  const verificationInFlight = useRef(false);
  const latestFaceEvidence = useRef<{ landmarks: number[][]; history: number[] } | null>(null);
  const blinkDetectorRef = useRef<BlinkDetector>(new BlinkDetector());

  // Clean reset function for complete state wipe on Retry / Restart
  const resetAllCheckinState = () => {
    verificationInFlight.current = false;
    latestFaceEvidence.current = null;
    setBlinkDetected(false);
    setBlinkProgress(0);
    setFaceDetectedInFrame(false);
    setMultipleFacesDetected(false);
    setDetectedFaceCount(0);
    setLastDetectedDescriptor(null);
    setLivenessStatus('Position your face inside the frame');
    setVerifiedRecord(null);
    setBlinkAlertNotice(null);
    setIsShakeActive(false);
    setScanAttempts(0);
    setLiveMatchStatus({ isMatch: false, distance: 1, confidencePct: 0, checked: false });
    setEnrollFaceError('');
    if (blinkDetectorRef.current) {
      blinkDetectorRef.current.reset();
    }
  };


  // Attendance Checker State
  const [checkHallTicket, setCheckHallTicket] = useState<string>('');
  const [checkError, setCheckError] = useState<string>('');
  const [isLoadingReport, setIsLoadingReport] = useState<boolean>(false);
  const [studentReport, setStudentReport] = useState<any>(null);

  // 1. Validate Session Token on load
  useEffect(() => {
    async function validateToken() {
      if (!token) {
        setStep('error');
        setErrorMessage('No active QR session token detected. Please scan the dynamic QR code on the faculty projector screen.');
        return;
      }

      try {
        const resp = await fetch(`/api/checkin/session/${encodeURIComponent(token)}`);
        const data = await safeJson(resp);

        if (resp.ok && data.valid) {
          setSessionData(data.session);
          setGeofenceData(data.geofence);
          setStep('hall_ticket_input');
        } else {
          setStep('error');
          setErrorMessage(data.detail || data.message || 'QR session has expired or is invalid. Please scan the current live QR code on the faculty screen.');
        }
      } catch (err: any) {
        setStep('error');
        setErrorMessage('Unable to connect to attendance verification service. Please scan the current live QR code.');
      }
    }

    validateToken();
  }, [token]);

  // Preload while the student completes the steps before the camera.
  useEffect(() => {
    let active = true;
    setIsModelLoading(true);
    setModelLoadFailed(false);
    void loadFaceApiModels().catch(() => false).then(loaded => {
      if (!active) return;
      setModelLoadFailed(!loaded);
      setIsModelLoading(false);
    });
    return () => { active = false; };
  }, [modelLoadAttempt]);

  const modelStatus = isModelLoading ? (
    <p role="status" className="text-sm">Downloading face recognition models. This may take a moment on mobile data.</p>
  ) : modelLoadFailed ? (
    <div className="space-y-2">
      <p role="alert" className="text-sm text-rose-600">Face recognition models could not load. Check your connection and retry.</p>
      <button type="button" className="btn-outline" onClick={() => {
        setIsModelLoading(true);
        setModelLoadAttempt(attempt => attempt + 1);
      }}>Retry model download</button>
    </div>
  ) : null;

  // 3. Hall Ticket Submit & First-Time Status Lookup
  const handleHallTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const formatted = hallTicket.trim().toUpperCase();

    if (!formatted) {
      setHallTicketError('Please enter your Roll Number / Hall Ticket.');
      return;
    }

    setHallTicketError('');
    setHallTicket(formatted);
    resetAllCheckinState();

    try {
      const resp = await fetch(`/api/student/check-status/${formatted}`);
      const data = await safeJson(resp);
      if (!resp.ok) throw new Error(data.detail || "Unable to check face enrollment. Please retry.");
      if (!data.isRegistered) {
        throw new Error("No approved student record was found for this hall ticket. Check the number or ask an administrator to approve your roster entry.");
      }

      // 1. If already marked present today / in this session -> Directly show Attendance Success!
      if (data.isAlreadyMarked && data.alreadyMarkedRecord) {
        if (data.profile?.name) setStudentName(data.profile.name);
        setVerifiedRecord(data.alreadyMarkedRecord);
        setStep('success');
        onMarked?.();
        return;
      }

      const enrolledVector = data.faceDescriptor || data.profile?.faceDescriptor;
      const hasValidVector = enrolledVector && Array.isArray(enrolledVector) && (enrolledVector.length === 128 || enrolledVector.length === 512);
      const isEnrolledOnServer = Boolean(data.isFaceEnrolled || data.profile?.faceEnrolled);

      if (hasValidVector || isEnrolledOnServer) {
        if (hasValidVector) {
          setEnrolledFaceDescriptor(enrolledVector);
        } else {
          setEnrolledFaceDescriptor(null); // Backend will verify authoritatively
        }
        if (data.profile?.name) setStudentName(data.profile.name);
        setStep('location_check');
        verifyLocation();
      } else {
        // Fresh registration: clean any stale flags and require Google verification first
        localStorage.removeItem(`enrolled_${formatted}`);
        setEnrolledFaceDescriptor(null);
        setEnrollmentToken(null);
        setGoogleError('');
        if (data.profile?.name) setStudentName(data.profile.name);
        enrollmentStartedRef.current = false;
        setEnrollStep('google');
        setStep('first_time_enrollment');
      }
    } catch (err) {
      setHallTicketError(err instanceof Error ? err.message : 'Unable to check enrollment. Please retry.');
    }
  };

  const verifyStudentGoogle = async (credential: string, ticket: string, purpose: 'enrollment' | 'report') => {
    const response = await fetch('/api/auth/student/verify-google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hall_ticket_no: ticket, credential, purpose }),
    });
    const data = await safeJson(response);
    if (!response.ok) throw new Error(data.detail || 'Google verification failed.');
    return data;
  };

  const handleEnrollmentGoogle = async (credential: string) => {
    setVerifyingGoogle(true);
    setGoogleError('');
    try {
      const data = await verifyStudentGoogle(credential, hallTicket, 'enrollment');
      if (!data.enrollment_token) throw new Error('Enrollment authorization was unavailable.');
      setEnrollmentToken(data.enrollment_token);
      setEnrollStep('face');
    } catch (error) {
      setGoogleError(error instanceof Error ? error.message : 'Google verification failed.');
    } finally {
      setVerifyingGoogle(false);
    }
  };

  // face enrollment error state
  const [enrollFaceError, setEnrollFaceError] = useState<string>('');

  const persistFaceEnrollment = async (descriptor: number[]) => {
    const resp = await fetch('/api/student/register-biometrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hallTicketNo: hallTicket,
        name: studentName || `Student (${hallTicket})`,
        branch: studentBranch,
        section: 'A',
        faceDescriptor: descriptor,
        biometricCredentialId: enrolledBioCredentialId || null,
        enrollmentToken: enrollmentToken
      })
    });
    const data = await safeJson(resp);

    if (!resp.ok || data.success === false) {
      throw new Error(data.detail || data.message || 'Face profile could not be saved. Please try again.');
    }

    return data;
  };

  // 4. Auto-start phone-style face enrollment when on enrollment step
  useEffect(() => {
    if (step !== 'first_time_enrollment' || enrollStep !== 'face') return;
    if (enrollmentStartedRef.current) return;
    if (isModelLoading || modelLoadFailed) return;
    if (!isEnrollmentCameraReady) return;
    if (enrollFaceError) return;

    const controller = new AbortController();
    enrollmentStartedRef.current = true;
    // Wait for webcam to be ready
    const startEnrollment = async () => {
      await new Promise(r => setTimeout(r, 1200)); // give webcam time to init
      if (controller.signal.aborted) return;
      const video = webcamRef.current?.video;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        setEnrollFaceError('Camera not available. Please allow camera access.');
        return;
      }

      enrollmentStartedRef.current = true;
      setIsCapturingFace(true);
      setEnrollFaceError('');

      const descriptor = await captureEnrollmentDescriptor(
        video,
        (progress) => setEnrollProgress(progress),
        8,    // 8 frames
        500,
        controller.signal
      );

      if (controller.signal.aborted) return;
      setIsCapturingFace(false);

      if (descriptor && descriptor.length === 128) {
        setEnrolledFaceDescriptor(descriptor);
        setEnrollFaceError('');
        setEnrollProgress({
          framesCollected: 8,
          totalFrames: 8,
          pct: 100,
          status: 'processing',
          message: 'Saving your face profile...'
        });

        // 1. Save permanently to PostgreSQL database before attendance scan.
        try {
          await persistFaceEnrollment(descriptor);
          if (controller.signal.aborted) return;
          localStorage.setItem(`enrolled_${hallTicket}`, 'true');
          setEnrollProgress({ framesCollected: 8, totalFrames: 8, pct: 100, status: 'done', message: 'Face profile saved. Starting attendance scan...' });
        } catch (saveErr) {
          console.warn('Auto biometric save error:', saveErr);
          enrollmentStartedRef.current = false;
          setEnrollFaceError(saveErr instanceof Error ? saveErr.message : 'Face profile could not be saved. Please try again.');
          setEnrollProgress({
            framesCollected: 0,
            totalFrames: 8,
            pct: 0,
            status: 'error',
            message: 'Registration save failed'
          });
          return;
        }

        // 2. Automatically advance DIRECTLY to live attendance detection!
        setTimeout(() => {
          if (!controller.signal.aborted) verifyLocation();
        }, 1200);
      } else {
        enrollmentStartedRef.current = false; // allow retry
        setEnrollFaceError('Face not detected. Please ensure good lighting, remove glasses if needed, and look directly at the camera.');
        setEnrollProgress({ framesCollected: 0, totalFrames: 8, pct: 0, status: 'error', message: 'Scan failed — tap Retry' });
      }
    };

    startEnrollment();
    return () => { controller.abort(); enrollmentStartedRef.current = false; };
  }, [step, enrollStep, isModelLoading, modelLoadFailed, isEnrollmentCameraReady, enrollFaceError]);

  // 4b. Manual retry button
  const handleRetryFaceEnrollment = () => {
    enrollmentStartedRef.current = false;
    setEnrollFaceError('');
    setEnrollProgress({ framesCollected: 0, totalFrames: 8, pct: 0, status: 'scanning', message: 'Get ready — center your face' });
    // Re-trigger the effect by resetting enrollment step
    setEnrollStep('face');
  };



  // 5. First-Time User: Register Platform Biometrics (Fingerprint / Passkey)
  const handleRegisterBiometrics = async () => {
    try {
      const bioRes = await enrollPlatformBiometrics(
        hallTicket,
        studentName || `Student ${hallTicket}`,
        `${hallTicket.toLowerCase()}@sbit.ac.in`,
        enrollmentToken
      );
      if (!bioRes.success || !bioRes.credentialId) {
        alert(bioRes.message || 'Passkey enrollment failed. Please retry.');
        return;
      }
      setEnrolledBioCredentialId(bioRes.credentialId);
      verifyLocation();
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Passkey enrollment failed.');
    }
  };

  // 6. Geolocation (Seamless & Non-Intrusive — Dynamic Session Baseline)
  const locationRequest = useRef<AbortController | null>(null);
  useEffect(() => () => locationRequest.current?.abort(), [token, mode]);

  const verifyLocation = async () => {
    locationRequest.current?.abort();
    const controller = new AbortController();
    locationRequest.current = controller;
    setCurrentCoords(null);
    setStep('location_check');
    let centerLat: number, centerLng: number, sessionRadius: number;
    try {
      if (!token) throw new Error('Scan the current faculty QR code to load the session location.');
      // Refresh on retries too: another GPS reading cannot repair missing session data.
      const response = await fetch(`/api/checkin/session/${encodeURIComponent(token)}`, {
        cache: 'no-store', signal: controller.signal,
      });
      const data = await safeJson(response);
      if (controller.signal.aborted) return;
      if (!response.ok || !data.valid) throw new Error(typeof data.detail === 'string' ? data.detail : 'Session expired. Scan the current faculty QR code.');
      const latitude = data.geofence?.centerLat ?? data.session?.faculty_lat;
      const longitude = data.geofence?.centerLng ?? data.session?.faculty_lng;
      const radius = data.geofence?.radiusMeters ?? data.session?.radius_meters;
      if ([latitude, longitude, radius].some(value => value == null || value === '')) throw new Error('This session has no saved faculty location. Ask the faculty to start a new session and scan its QR code.');
      centerLat = Number(latitude);
      centerLng = Number(longitude);
      sessionRadius = Number(radius);
      if (![centerLat, centerLng, sessionRadius].every(Number.isFinite) || Math.abs(centerLat) > 90 || Math.abs(centerLng) > 180 || sessionRadius <= 0) throw new Error('The session location is invalid. Ask the faculty to start a new session.');
      setSessionData(data.session);
      setGeofenceData(data.geofence);
    } catch (error) {
      if (controller.signal.aborted) return;
      setErrorMessage(error instanceof Error ? error.message : 'Could not load the session location. Retry when connected.');
      setStep('location_error');
      return;
    }
    try {
      const { latitude: lat, longitude: lng } = await waitForAccurateLocation(sessionRadius, controller.signal);
      if (controller.signal.aborted) return;
      const distance = calculateDistance(lat, lng, centerLat, centerLng);
      setDistanceMeters(distance);

      if (distance > sessionRadius) {
        setErrorMessage(`Your reported location is ${distance}m from the faculty location saved when this session started (allowed: ${sessionRadius}m). If you are beside the faculty, ask them to end this session and start a new one with precise location enabled, preferably on a GPS-enabled phone. Then scan the new QR code.`);
        setStep('location_error');
        return;
      }

      setCurrentCoords({ lat, lng });
      setStep('camera_scan');
    } catch (error) {
      if (controller.signal.aborted) return;
      setErrorMessage(error instanceof Error ? error.message : 'Could not obtain your location.');
      setStep('location_error');
    }
  };

  // 7. Real-Time Camera, Eye Blink Liveness & Live Face Matching Loop
  useEffect(() => {
    if (step !== 'camera_scan' || isModelLoading || modelLoadFailed || enrollFaceError) return;

    const detector = blinkDetectorRef.current;
    detector.reset();
    let isProcessing = false;
    let submitted = false;
    let cancelled = false;

    const interval = setInterval(async () => {
      if (submitted || isProcessing || !webcamRef.current?.video) return;
      const video = webcamRef.current.video;
      if (video.readyState < 2) return;

      isProcessing = true;
      try {
        const detection = await detectFaceWithLandmarks(video);
        if (cancelled) return;

        if (detection?.multipleFaces) {
          detector.reset();
          latestFaceEvidence.current = null;
          setBlinkDetected(false);
          setFaceDetectedInFrame(true);
          setMultipleFacesDetected(true);
          setDetectedFaceCount(detection.faceCount || 2);
          setLivenessStatus(`⚠️ Multiple faces detected (${detection.faceCount || 2} people). Only 1 student must be in view.`);
          setLiveMatchStatus({ isMatch: false, distance: 1.0, confidencePct: 0, checked: false });
          return;
        }

        setMultipleFacesDetected(false);
        setDetectedFaceCount(detection ? 1 : 0);

        if (detection && detection.descriptor && detection.descriptor.length === 128) {
          setFaceDetectedInFrame(true);
          setLastDetectedDescriptor(detection.descriptor);

          // Calculate real-time face distance using current frame
          let currentDistance = 1.0;
          let currentConfidence = 0;
          let isCurrentFaceMatch = true;
          const isVerifyingOnServer = !enrolledFaceDescriptor;

          if (enrolledFaceDescriptor && enrolledFaceDescriptor.length === 128) {
            currentDistance = calculateFaceDistance(enrolledFaceDescriptor, detection.descriptor);
            currentConfidence = calculateConfidencePct(currentDistance, 0.48);
            isCurrentFaceMatch = currentDistance <= 0.48;
            setLiveMatchStatus({
              isMatch: isCurrentFaceMatch,
              distance: Number(currentDistance.toFixed(3)),
              confidencePct: currentConfidence,
              checked: true
            });
          } else {
            // Server-side verification mode: descriptor will be checked securely by backend
            setLiveMatchStatus({ isMatch: true, distance: 0, confidencePct: 100, checked: false });
          }

          if (detection.landmarks) {
            const { hasBlinked, isClosed, progressPct } = detector.processFrame(detection.landmarks);
            setBlinkProgress(progressPct);
            latestFaceEvidence.current = { landmarks: extractLandmarkPoints(detection.landmarks), history: detector.getEarHistory() };

            // Only trigger on the specific frame that completes a blink (hasBlinked is now per-frame, not permanent)
            if (hasBlinked) {
              setBlinkDetected(true);
              
              // Proceed to server verification when within match tolerance (<= 0.52) or when verifying on server
              if (isCurrentFaceMatch || isVerifyingOnServer || currentDistance <= 0.52) {
                setBlinkAlertNotice(null);
                setLivenessStatus('Identity & Liveness verified — recording attendance...');
                submitted = true;
                clearInterval(interval);
                const landmarkPoints = extractLandmarkPoints(detection.landmarks);
                const earHistory = detector.getEarHistory();
                handleFinalVerification(detection.descriptor, true, landmarkPoints, earHistory);
                return;
              } else {
                // Local enrolled descriptor exists and clearly does not match another person (> 0.52)
                submitted = true;
                clearInterval(interval);
                setStep('error');
                setErrorMessage(`Face Verification Failed: The live face does not match the registered biometric profile for Roll No. ${hallTicket} (Similarity: ${currentConfidence}% | Required: ≥ 80%).`);
                return;
              }
            } else if (isClosed) {
              setLivenessStatus(
                isVerifyingOnServer || isCurrentFaceMatch
                  ? 'Blink detected — reopen eyes to complete'
                  : 'Align face with camera and blink naturally'
              );
            } else {
              setLivenessStatus(
                isVerifyingOnServer || isCurrentFaceMatch
                  ? 'Face verified — blink naturally once to confirm'
                  : 'Align face with camera and blink naturally'
              );
            }
          } else {
            setLivenessStatus(
              isVerifyingOnServer || isCurrentFaceMatch
                ? 'Face detected — ready to confirm'
                : 'Center your face in the frame'
            );
          }
        } else {
          detector.reset();
          latestFaceEvidence.current = null;
          setBlinkDetected(false);
          setLastDetectedDescriptor(null);
          setFaceDetectedInFrame(false);
          setLivenessStatus('Position your face inside the frame');
          setLiveMatchStatus({ isMatch: false, distance: 1.0, confidencePct: 0, checked: false });
        }
      } catch (err) {
        console.warn('Frame processing note:', err);
      } finally {
        isProcessing = false;
      }
    }, 75);

    return () => { cancelled = true; clearInterval(interval); };
  }, [step, isModelLoading, modelLoadFailed, enrolledFaceDescriptor, enrollFaceError]);

  // 8. Submit Final Attendance Verification
  const handleFinalVerification = async (
    faceDescriptor: number[],
    isBlinkVerified: boolean,
    faceLandmarks?: number[][],
    earHistory?: number[],
    isBiometricFallback: boolean = false,
    webauthnAssertion?: any
  ) => {
    if (!isBiometricFallback && !isBlinkVerified) {
      setLivenessStatus('Blink once to confirm liveness before attendance is marked.');
      return;
    }

    // If locally cached enrolled descriptor is present, perform client-side pre-check (calibrated 0.48 boundary with 0.52 tolerance)
    if (!isBiometricFallback && enrolledFaceDescriptor && enrolledFaceDescriptor.length === 128) {
      const dist = calculateFaceDistance(enrolledFaceDescriptor, faceDescriptor);
      if (dist > 0.52) {
        const conf = calculateConfidencePct(dist, 0.48);
        setStep('error');
        setErrorMessage(`Face Verification Failed: The live face (similarity: ${conf}%) does not match the registered biometrics for Roll No. ${hallTicket}. Please ensure the correct enrolled student is in front of the camera with good lighting.`);
        return;
      }
    }

    if (!currentCoords) { verifyLocation(); return; }
    if (verificationInFlight.current) return;
    if (!isBiometricFallback && (!faceLandmarks || !earHistory)) {
      setLivenessStatus('Please complete a fresh blink in front of the camera.');
      return;
    }
    verificationInFlight.current = true;
    const effectiveCoords = currentCoords;

    setStep('verifying');

    try {
      // 1. Fetch ephemeral server liveness challenge nonce
      let challengeToken: string | undefined = undefined;
      try {
        const cResp = await fetch('/api/checkin/challenge');
        if (cResp.ok) {
          const cData = await safeJson(cResp);
          if (cData?.challenge) challengeToken = cData.challenge;
        }
      } catch (cErr) {
        console.warn('Challenge nonce fetch note:', cErr);
      }

      if (!isBiometricFallback && !challengeToken) throw new Error("Could not start a secure face check. Please retry.");

      // 2. Capture live camera frame snapshot at blink moment
      let captureImage: string | undefined = undefined;
      try {
        if (webcamRef.current) {
          const snap = webcamRef.current.getScreenshot();
          if (snap) captureImage = snap;
        }
      } catch (sErr) {
        console.warn('Camera snapshot capture note:', sErr);
      }

      const normalizedHallTicket = (hallTicket || studentTicket || '').trim().toUpperCase();
      if (!normalizedHallTicket) {
        throw new Error('Hall ticket number is missing. Please sign in again.');
      }

      const payload: Record<string, any> = {
        token: token || '',
        hallTicket: normalizedHallTicket,
        lat: effectiveCoords.lat,
        lng: effectiveCoords.lng,
        faceDescriptor: isBiometricFallback ? null : faceDescriptor,
        faceLandmarks: faceLandmarks || null,
        earHistory: earHistory || null,
        blinkVerified: isBlinkVerified,
        biometricVerified: isBiometricFallback,
        studentName: studentName || `Student (${normalizedHallTicket})`,
        webauthnAssertion: webauthnAssertion || null,
        challengeToken: challengeToken || null,
        captureImage: captureImage || null
      };

      const resp = await fetch('/api/checkin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload)
      });

      const data = await safeJson(resp);

      if (resp.ok && data.success) {
        setVerifiedRecord(data.record);
        setStep('success');
        onMarked?.();
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.6 }
        });
      } else {
        setStep('error');
        setErrorMessage(data.detail || data.message || data.error || 'Attendance verification was not approved.');
      }
    } catch (err: any) {
      setStep('error');
      setErrorMessage(err.message || 'Unable to connect to verification server. Please try again.');
    } finally {
      verificationInFlight.current = false;
    }
  };


  // 9. Hardware Biometric Fallback
  const handleBiometricFallback = async () => {
    try {
      const result = await verifyPlatformBiometrics(hallTicket);
      if (result.success && result.assertion) {
        await handleFinalVerification([], false, undefined, undefined, true, result.assertion);
      } else {
        alert(result.message || 'Device biometric authentication was cancelled or failed.');
      }
    } catch (err: any) {
      alert(`Biometric notice: ${err.message || 'Platform authenticator not available'}`);
    }
  };

  // 10. Self-Service Attendance Lookup Handler
  const handleCheckAttendance = async (credential: string) => {
    const formatted = checkHallTicket.trim().toUpperCase();

    if (!formatted) {
      setCheckError('Please enter your Roll Number / Hall Ticket.');
      return;
    }

    setCheckError('');
    setIsLoadingReport(true);
    setStudentReport(null);

    try {
      const verification = await verifyStudentGoogle(credential, formatted, 'report');
      const resp = await fetch(`/api/student/records/${formatted}`, {
        headers: { 'X-Student-Report-Token': verification.report_token }
      });
      if (!resp.ok) throw new Error('Attendance lookup failed.');
      const data = await safeJson(resp);
      setStudentReport(data);
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Attendance lookup failed.');
      setStudentReport(null);
    } finally {
      setIsLoadingReport(false);
    }
  };

  return (
    <div className={sessionToken ? 'w-full min-w-0' : 'min-h-[100dvh] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white transition-colors flex flex-col items-center justify-between p-3.5 sm:p-6 lg:p-8 w-full max-w-full box-border'}>
      
      {/* Header Bar */}
      {!sessionToken && <header className="w-full max-w-xl flex items-center justify-between pb-4 sm:pb-6 gap-2">
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src="/assets/logos/logo.png"
            alt="Smart Attend Logo"
            className="w-11 h-11 sm:w-12 sm:h-12 object-contain flex-shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight font-heading leading-tight truncate">
                Smart Attend
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-heading">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                ACTIVE
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate">
              SBIT Khammam • Student Portal
            </p>
          </div>
        </div>

        {/* Theme Switcher */}
        <button
          type="button"
          onClick={toggleTheme}
          className="p-2.5 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex-shrink-0"
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
        </button>
      </header>}

      {/* Main Card Container */}
      <section className={sessionToken ? 'min-w-0 w-full' : 'w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-7 shadow-xl relative z-10 transition-all'}>
        
        {/* Navigation Tabs */}
        {!sessionToken && <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700/60 mb-6 text-xs font-bold font-heading">
          <button
            type="button"
            onClick={() => setMode('checkin')}
            className={`py-2.5 px-3 rounded-xl transition-all flex items-center justify-center gap-2 ${
              mode === 'checkin'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-extrabold border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <QrCode className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>Fast Check-In</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('check_attendance')}
            className={`py-2.5 px-3 rounded-xl transition-all flex items-center justify-center gap-2 ${
              mode === 'check_attendance'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-extrabold border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>My Attendance</span>
          </button>
        </div>

        }
        {/* ════════ MODE 1: FAST CHECK-IN ════════ */}
        {mode === 'checkin' && (
          <div className="space-y-6">
            
            {/* STEP 0: VALIDATING SESSION */}
            {step === 'validating_session' && (
              <div className="py-12 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-600 dark:text-teal-400 flex items-center justify-center mx-auto">
                  <RefreshCw className="w-6 h-6 animate-spin" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white font-heading">
                    Connecting to Classroom Session...
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Verifying encrypted session token
                  </p>
                </div>
              </div>
            )}

            {/* STEP 1: ROLL NUMBER INPUT */}
            {step === 'hall_ticket_input' && (
              <form onSubmit={handleHallTicketSubmit} className="space-y-5">
                
                {/* Active Session Info Pill */}
                {sessionData && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-xs flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-slate-400 font-semibold uppercase block">Active Lecture</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">{sessionData.sessionTitle || "Classroom Session"}</span>
                    </div>
                    <span className="font-mono text-teal-600 dark:text-teal-400 font-bold">
                      {sessionData.branch || "CSE"} • Sec {sessionData.section || "A"}
                    </span>
                  </div>
                )}

                <div className="space-y-2 text-left">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider font-heading">
                    Enter Roll Number / Hall Ticket
                  </label>
                  <div className="relative">
                    <User className="w-5 h-5 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={hallTicket}
                      readOnly={Boolean(studentTicket)}
                      onChange={(e) => {
                        setHallTicket(e.target.value.toUpperCase());
                        setHallTicketError('');
                      }}
                      placeholder="e.g. 24M61A6601"
                      maxLength={12}
                      className="w-full pl-11 pr-4 py-3.5 bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono text-base font-bold placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white transition-all tracking-wider uppercase"
                      autoFocus
                    />
                  </div>
                  {hallTicketError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1 mt-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>{hallTicketError}</span>
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 font-extrabold py-3.5 px-6 rounded-xl text-xs uppercase tracking-wider shadow-sm transition-all flex items-center justify-center gap-2 font-heading"
                >
                  <span>Continue to Face Verification</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {/* STEP 2B: FIRST-TIME STUDENT ENROLLMENT */}
            {step === 'first_time_enrollment' && (
              <div className="space-y-5 text-center">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-left">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider mb-1 font-heading">
                    <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>First-Time Face Registration</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Roll Number: <strong className="font-mono text-teal-600 dark:text-teal-400">{hallTicket}</strong>. Complete verification to enroll your biometric profile securely.
                  </p>
                </div>

                {enrollStep === 'google' && (
                  <div className="space-y-3">
                    <p>Continue with the Gmail account registered for your hall ticket.</p>
                    {verifyingGoogle ? <p role="status">Verifying Google account…</p>
                      : <GoogleVerification onCredential={handleEnrollmentGoogle} />}
                    {googleError && <p role="alert" className="text-rose-600">{googleError}</p>}
                  </div>
                )}

                {/* Sub-step 1: Face ID-style Scanner */}
                {enrollStep === 'face' && (
                  <div className="space-y-5">

                    {/* Face ID Scanner Viewport */}
                    <div className="relative flex flex-col items-center">
                      {/* Camera + animated oval overlay */}
                      <div className="relative w-full max-w-[260px] aspect-[13/16] mx-auto">

                        {/* Hidden webcam - powers the scanning but not shown directly */}
                        <div className="absolute inset-0 rounded-[48px] overflow-hidden">
                          <Webcam
                            ref={webcamRef}
                            audio={false}
                            mirrored={true}
                            screenshotFormat="image/jpeg"
                            videoConstraints={{ facingMode: 'user', width: 480, height: 640 }}
                            onUserMedia={() => setIsEnrollmentCameraReady(true)}
                            onUserMediaError={() => {
                              setIsEnrollmentCameraReady(false);
                              setEnrollFaceError('Camera access failed. Please allow camera permission and retry.');
                            }}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        {/* Dark vignette overlay */}
                        <div className="absolute inset-0 rounded-[48px] bg-slate-950/30 pointer-events-none" />

                        {/* Face oval frame */}
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <svg width="220" height="280" viewBox="0 0 220 280" className="overflow-visible">
                            {/* Outer dark mask */}
                            <defs>
                              <mask id="ovalMask">
                                <rect width="220" height="280" fill="white"/>
                                <ellipse cx="110" cy="140" rx="88" ry="112" fill="black"/>
                              </mask>
                              {/* Animated gradient for the scanning arc */}
                              <linearGradient id="arcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                                <stop offset="0%" stopColor="#10b981" stopOpacity="0"/>
                                <stop offset="50%" stopColor="#10b981" stopOpacity="1"/>
                                <stop offset="100%" stopColor="#34d399" stopOpacity="0.8"/>
                              </linearGradient>
                            </defs>

                            {/* Static oval border */}
                            <ellipse
                              cx="110" cy="140" rx="88" ry="112"
                              fill="none"
                              strokeWidth="2"
                              stroke={
                                enrollProgress.status === 'done'
                                  ? '#10b981'
                                  : enrollProgress.status === 'error'
                                  ? '#f43f5e'
                                  : 'rgba(255,255,255,0.25)'
                              }
                              strokeDasharray={enrollProgress.status === 'scanning' || enrollProgress.status === 'processing' ? '8 4' : undefined}
                            />

                            {/* Animated scanning arc (progress) */}
                            {(enrollProgress.status === 'scanning' || enrollProgress.status === 'processing') && (
                              <ellipse
                                cx="110" cy="140" rx="88" ry="112"
                                fill="none"
                                strokeWidth="3"
                                stroke="url(#arcGrad)"
                                strokeDasharray={`${(enrollProgress.pct / 100) * 628} 628`}
                                strokeDashoffset="0"
                                strokeLinecap="round"
                                style={{ transition: 'stroke-dasharray 0.4s ease' }}
                                transform="rotate(-90 110 140)"
                              />
                            )}

                            {/* Success full circle */}
                            {enrollProgress.status === 'done' && (
                              <ellipse
                                cx="110" cy="140" rx="88" ry="112"
                                fill="none"
                                strokeWidth="3"
                                stroke="#10b981"
                                strokeDasharray="0"
                                className="animate-pulse"
                              />
                            )}

                            {/* Corner tick marks */}
                            {[0, 90, 180, 270].map((angle) => {
                              const rad = (angle - 90) * Math.PI / 180;
                              const x = 110 + 88 * Math.cos(rad);
                              const y = 140 + 112 * Math.sin(rad);
                              return (
                                <circle key={angle} cx={x} cy={y} r="3"
                                  fill={enrollProgress.pct > angle / 3.6 ? '#10b981' : 'rgba(255,255,255,0.2)'}
                                  style={{ transition: 'fill 0.3s' }}
                                />
                              );
                            })}
                          </svg>
                        </div>

                        {/* Status icon overlay */}
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          {enrollProgress.status === 'done' && (
                            <div className="w-16 h-16 rounded-full bg-emerald-500/90 backdrop-blur-sm flex items-center justify-center shadow-lg shadow-emerald-500/40">
                              <Check className="w-8 h-8 text-white" strokeWidth={3} />
                            </div>
                          )}
                          {enrollProgress.status === 'error' && (
                            <div className="w-16 h-16 rounded-full bg-rose-500/90 backdrop-blur-sm flex items-center justify-center">
                              <AlertCircle className="w-8 h-8 text-white" />
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Progress dots */}
                      <div className="flex gap-1.5 mt-4">
                        {Array.from({ length: enrollProgress.totalFrames }).map((_, i) => (
                          <div
                            key={i}
                            className={`h-1.5 rounded-full transition-all duration-300 ${
                              i < enrollProgress.framesCollected
                                ? 'w-4 bg-emerald-500'
                                : 'w-1.5 bg-slate-300 dark:bg-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Status message */}
                    <div className="text-center space-y-1">
                      <p className={`text-sm font-bold font-heading ${
                        enrollProgress.status === 'done' ? 'text-emerald-600 dark:text-emerald-400' :
                        enrollProgress.status === 'error' ? 'text-rose-600 dark:text-rose-400' :
                        'text-slate-800 dark:text-slate-200'
                      }`}>
                        {enrollProgress.message}
                      </p>
                      {enrollProgress.status === 'scanning' && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Keep your face centered and well-lit • {enrollProgress.framesCollected}/{enrollProgress.totalFrames} frames
                        </p>
                      )}
                      {enrollProgress.status === 'processing' && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Creating your unique biometric template...
                        </p>
                      )}
                    </div>

                    {/* Done state with immediate proceed button */}
                    {enrollProgress.status === 'done' && (
                      <button
                        type="button"
                        onClick={() => {
                          setStep('location_check');
                          verifyLocation();
                        }}
                        className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2 font-heading"
                      >
                        <Check className="w-4 h-4" />
                        <span>Proceed to Face Attendance →</span>
                      </button>
                    )}

                    {/* Error state with retry */}
                    {enrollProgress.status === 'error' && (
                      <div className="space-y-3">
                        {enrollFaceError && (
                          <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                            <p className="text-xs text-rose-700 dark:text-rose-300 font-medium leading-relaxed">{enrollFaceError}</p>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={handleRetryFaceEnrollment}
                          className="w-full py-3.5 px-4 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 font-extrabold text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2 font-heading"
                        >
                          <RefreshCw className="w-4 h-4" />
                          <span>Retry Face Scan</span>
                        </button>
                      </div>
                    )}

                    {modelStatus}
                  </div>
                )}

                {/* Sub-step 2: Biometrics Option */}
                {enrollStep === 'fingerprint' && (
                  <div className="space-y-5 py-2">
                    {/* Success confirmation */}
                    <div className="text-center space-y-3">
                      <div className="w-16 h-16 rounded-full bg-emerald-500/10 border-2 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                        <Check className="w-8 h-8" strokeWidth={2.5} />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white font-heading">Face Registered!</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          Your biometric profile has been saved securely
                        </p>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-left">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 font-heading">
                        <Fingerprint className="w-4 h-4 text-indigo-500" />
                        <span>Add Device Passkey (Optional)</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Bind your fingerprint or Face ID for instant backup authentication.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleRegisterBiometrics}
                      className="w-full py-3.5 px-4 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 font-extrabold text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2 font-heading"
                    >
                      <ArrowRight className="w-4 h-4" />
                      <span>Continue to Attendance</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* STEP 3: LOCATION CHECKING */}
            {step === 'location_check' && (
              <div className="py-10 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-600 dark:text-teal-400 flex items-center justify-center mx-auto">
                  <MapPin className="w-6 h-6 animate-bounce" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white font-heading">
                    Verifying Classroom Location...
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Checking distance to active lecture session (150m radius).
                  </p>
                </div>
              </div>
            )}

            {/* LOCATION ERROR */}
            {step === 'location_error' && (
              <div className="space-y-5 text-center">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-heading">Location Verification Notice</h3>
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1 leading-relaxed">{errorMessage}</p>
                </div>
                <div className="space-y-2.5">
                  <button
                    onClick={verifyLocation}
                    className="w-full bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 font-bold py-3 px-4 rounded-xl text-xs uppercase tracking-wider transition font-heading flex items-center justify-center gap-2"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry Location Check</span>
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4 & 5: PROFESSIONAL FACE RECOGNITION SCAN */}
            {step === 'camera_scan' && (
              <div className="space-y-4 text-center">
                {modelStatus}
                
                {/* Student Info & Liveness Checklist Bar */}
                <div className="flex items-center justify-center gap-2 flex-wrap text-xs">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <UserCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span className="text-slate-500 dark:text-slate-400">Roll:</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{hallTicket}</span>
                  </div>

                  {multipleFacesDetected ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-bold text-[11px] animate-pulse">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                      <span>Multiple Faces ({detectedFaceCount}) — Blocked</span>
                    </div>
                  ) : liveMatchStatus.checked ? (
                    <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-bold text-[11px] ${
                      liveMatchStatus.isMatch
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                    }`}>
                      <span className={`w-2 h-2 rounded-full ${liveMatchStatus.isMatch ? 'bg-emerald-500' : 'bg-rose-500 animate-ping'}`} />
                      <span>{liveMatchStatus.isMatch ? `Face Matched (${liveMatchStatus.confidencePct}%) ✓` : `⚠️ Mismatch (${liveMatchStatus.confidencePct}% Match)`}</span>
                    </div>
                  ) : faceDetectedInFrame ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-bold text-[11px] bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20">
                      <span className="w-2 h-2 rounded-full bg-teal-500" />
                      <span>Face Detected ✓</span>
                    </div>
                  ) : null}

                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-[11px]">
                    {multipleFacesDetected ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-500" />
                        <span className="text-rose-600 dark:text-rose-400">1 Person Only</span>
                      </>
                    ) : liveMatchStatus.checked && !liveMatchStatus.isMatch ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-500" />
                        <span className="text-rose-600 dark:text-rose-400">Identity Mismatch</span>
                      </>
                    ) : (
                      <>
                        <span className={`w-2 h-2 rounded-full ${blinkDetected ? 'bg-emerald-500' : faceDetectedInFrame ? 'bg-amber-500 animate-pulse' : 'bg-slate-400'}`} />
                        <span className={blinkDetected ? 'text-emerald-700 dark:text-emerald-300' : faceDetectedInFrame ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400'}>
                          {blinkDetected ? 'Blink Verified ✓' : 'Blink Check'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Clean Camera Viewport Container */}
                <div className="relative w-full aspect-square max-w-[300px] mx-auto rounded-3xl overflow-hidden bg-slate-950 border border-slate-700/80 shadow-lg">
                  <Webcam
                    ref={webcamRef}
                    audio={false}
                    mirrored={true}
                    screenshotFormat="image/jpeg"
                    videoConstraints={{ facingMode: 'user', width: 480, height: 480 }}
                    className="w-full h-full object-cover"
                  />

                  {/* Refined Face Alignment Oval */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div
                      className={`w-48 h-60 rounded-[64px] border-2 transition-all duration-300 ${
                        multipleFacesDetected
                          ? 'border-rose-500 shadow-[0_0_24px_rgba(244,63,94,0.7)] scale-[1.02]'
                          : liveMatchStatus.checked && !liveMatchStatus.isMatch
                          ? 'border-rose-500 shadow-[0_0_22px_rgba(244,63,94,0.6)] scale-[1.01]'
                          : blinkDetected
                          ? 'border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.5)] scale-[1.03]'
                          : faceDetectedInFrame
                          ? liveMatchStatus.checked && liveMatchStatus.isMatch
                            ? 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.4)] scale-[1.01]'
                            : 'border-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.3)] scale-[1.01]'
                          : 'border-white/40 border-dashed'
                      }`}
                    ></div>
                  </div>

                  {/* Bottom Status Pill */}
                  <div className="absolute bottom-3 left-3 right-3 bg-slate-950/85 backdrop-blur-md rounded-xl p-2 text-white text-xs font-semibold shadow-md space-y-1">
                    <div className="flex items-center justify-between px-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Eye className={`w-3.5 h-3.5 flex-shrink-0 ${multipleFacesDetected || (liveMatchStatus.checked && !liveMatchStatus.isMatch) ? 'text-rose-400' : blinkDetected ? 'text-emerald-400' : 'text-amber-400 animate-pulse'}`} />
                        <span className="truncate text-[11px]">
                          {multipleFacesDetected
                            ? `⚠️ Multiple faces (${detectedFaceCount}) — only 1 allowed`
                            : liveMatchStatus.checked && !liveMatchStatus.isMatch
                            ? `⚠️ Face Mismatch (${liveMatchStatus.confidencePct}% match)`
                            : livenessStatus}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-300 font-bold flex-shrink-0">{blinkProgress}%</span>
                    </div>

                    {/* Progress Track */}
                    <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${multipleFacesDetected || (liveMatchStatus.checked && !liveMatchStatus.isMatch) ? 'bg-rose-500' : blinkDetected ? 'bg-emerald-500' : 'bg-gradient-to-r from-amber-500 to-emerald-500'}`}
                        style={{ width: `${blinkProgress}%` }}
                      ></div>
                    </div>
                  </div>
                </div>

                {/* Primary Action Button & Visual Feedback Area */}
                <div className={`space-y-2 pt-1 ${isShakeActive ? 'animate-shake' : ''}`}>
                  
                  {/* Multi-Face Warning Banner */}
                  {multipleFacesDetected && (
                    <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs font-semibold text-left space-y-1">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-500 flex-shrink-0" />
                        <p className="flex-1 text-[11px] leading-tight">
                          Multiple faces detected in camera frame ({detectedFaceCount} people). Please ensure only 1 student is in view.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Alert Guidance Banner when live match fails */}
                  {liveMatchStatus.checked && !liveMatchStatus.isMatch && !multipleFacesDetected && (
                    <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs font-semibold text-left space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-500 flex-shrink-0 mt-0.5" />
                        <div className="flex-1 text-[11px] leading-tight space-y-1">
                          <p className="font-bold text-rose-600 dark:text-rose-400">
                            Face Verification Failed: Mismatch
                          </p>
                          <p className="text-slate-600 dark:text-slate-300">
                            The live face does not match the registered biometric profile for Roll No. <strong className="font-mono">{hallTicket}</strong> (Similarity: {liveMatchStatus.confidencePct}% | Required: ≥ 80%).
                          </p>
                        </div>
                      </div>
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setStep('error');
                            setErrorMessage(`Face Verification Failed: The live face does not match the enrolled biometric profile for Roll No. ${hallTicket} (Similarity: ${liveMatchStatus.confidencePct}% | Required: ≥ 80%).`);
                          }}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors inline-flex items-center gap-1 shadow-sm"
                        >
                          View Failure Details
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Alert Guidance Banner when clicked without blink */}
                  {blinkAlertNotice && !blinkDetected && !liveMatchStatus.checked && !multipleFacesDetected && (
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-semibold text-left">
                      <Eye className="w-4 h-4 text-amber-500 flex-shrink-0 animate-pulse" />
                      <p className="flex-1 text-[11px] leading-tight">{blinkAlertNotice}</p>
                    </div>
                  )}

                  {!faceDetectedInFrame && !blinkAlertNotice && !multipleFacesDetected && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <AlertCircle className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 flex-shrink-0" />
                      <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">Center your face in the oval for detection</p>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!faceDetectedInFrame || multipleFacesDetected}
                    onClick={() => {
                      if (multipleFacesDetected) {
                        setBlinkAlertNotice('Multiple faces detected. Please make sure only 1 person is in frame.');
                        setIsShakeActive(true);
                        setTimeout(() => setIsShakeActive(false), 450);
                        return;
                      }

                      if (!faceDetectedInFrame || !lastDetectedDescriptor) {
                        setBlinkAlertNotice('Please position and center your face inside the oval first.');
                        setIsShakeActive(true);
                        setTimeout(() => setIsShakeActive(false), 450);
                        return;
                      }

                      if (liveMatchStatus.checked && !liveMatchStatus.isMatch) {
                        setStep('error');
                        setErrorMessage(`Face Verification Failed: The live face does not match the registered biometrics for Roll No. ${hallTicket} (Similarity: ${liveMatchStatus.confidencePct}% | Required: ≥ 80%). Please ensure the enrolled student is looking directly at the camera with clear lighting.`);
                        return;
                      }

                      setBlinkAlertNotice(null);
                      handleFinalVerification(lastDetectedDescriptor, blinkDetected, latestFaceEvidence.current?.landmarks, latestFaceEvidence.current?.history);
                    }}
                    className={`w-full py-3.5 px-4 rounded-xl font-extrabold text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2 font-heading ${
                      !faceDetectedInFrame || multipleFacesDetected
                        ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed'
                        : liveMatchStatus.checked && !liveMatchStatus.isMatch
                        ? 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer shadow-rose-500/25 shadow-lg active:scale-[0.98]'
                        : !blinkDetected
                        ? 'bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-700 dark:text-amber-300 border-2 border-amber-500/40 shadow-amber-500/10 cursor-pointer active:scale-[0.99]'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-500/25 shadow-lg active:scale-[0.98]'
                    }`}
                  >
                    {!faceDetectedInFrame ? (
                      <>
                        <Camera className="w-4 h-4 text-slate-400" />
                        <span>Align Face in Oval</span>
                      </>
                    ) : multipleFacesDetected ? (
                      <>
                        <AlertTriangle className="w-4 h-4 text-rose-500" />
                        <span>Multiple Faces — 1 Person Allowed</span>
                      </>
                    ) : liveMatchStatus.checked && !liveMatchStatus.isMatch ? (
                      <>
                        <AlertTriangle className="w-4 h-4 text-white" />
                        <span>Face Mismatch — Tap to View Failure</span>
                      </>
                    ) : !blinkDetected ? (
                      <>
                        <Eye className="w-4 h-4 text-amber-500 dark:text-amber-400 animate-pulse" />
                        <span>Blink Naturally to Confirm</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Confirm & Mark Attendance</span>
                      </>
                    )}
                  </button>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleBiometricFallback}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl transition-colors border border-slate-200 dark:border-slate-700"
                    >
                      <Fingerprint className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Use Touch ID</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        resetAllCheckinState();
                        setStep('hall_ticket_input');
                      }}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl transition-colors border border-slate-200 dark:border-slate-700"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
                      <span>Change Roll</span>
                    </button>
                  </div>

                  {scanAttempts >= 2 && !blinkDetected && (
                    <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/40 text-[11px] text-indigo-700 dark:text-indigo-300 text-center animate-in fade-in">
                      Having difficulty with camera blink? You can tap <strong>Use Touch ID</strong> above.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 6: VERIFYING */}
            {step === 'verifying' && (
              <div className="py-12 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-600 dark:text-teal-400 flex items-center justify-center mx-auto">
                  <RefreshCw className="w-6 h-6 animate-spin" />
                </div>
                <div>
                  <p className="text-base font-bold text-slate-900 dark:text-white font-heading">
                    Recording Verified Attendance...
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Synchronizing timestamp with faculty live roster
                  </p>
                </div>
              </div>
            )}

            {/* STEP 7: SUCCESS */}
            {step === 'success' && verifiedRecord && (
              <div className="text-center space-y-5">
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-sm">
                  <CheckCircle2 className="w-9 h-9" />
                </div>

                <div>
                  <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white font-heading">
                    Attendance Marked!
                  </h2>
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider mt-1 font-heading">
                    Verified & Synced in Real-Time
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-left space-y-2.5 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">Roll Number:</span>
                    <span className="font-mono font-bold text-teal-600 dark:text-teal-400">{verifiedRecord.hallTicketNo || hallTicket}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">Verification:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {verifiedRecord.verificationMethod === 'biometric_fallback' ? 'Device Biometrics ✓' : 'Facial Recognition & Liveness ✓'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">Marked At:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{new Date(verifiedRecord.markedAt || Date.now()).toLocaleTimeString()}</span>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Your attendance has been pushed to the faculty live stream dashboard. You may now close this tab.
                </p>
              </div>
            )}

            {/* STEP 8: ERROR & FAILURE REPORT */}
            {step === 'error' && (() => {
              const errLower = (errorMessage || '').toLowerCase();
              const isLocationError =
                errLower.includes('radius') ||
                errLower.includes('geofence') ||
                errLower.includes('location') ||
                errLower.includes('gps');
              const isFaceError =
                errLower.includes('face') ||
                errLower.includes('biometric') ||
                errLower.includes('similarity');

              return (
                <div className="text-center space-y-5">
                  <div
                    className={`w-16 h-16 rounded-2xl ${
                      isLocationError
                        ? 'bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400'
                        : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
                    } border flex items-center justify-center mx-auto`}
                  >
                    {isLocationError ? <MapPin className="w-8 h-8" /> : <AlertTriangle className="w-8 h-8" />}
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
                      {isLocationError
                        ? 'Location Check Failed'
                        : isFaceError
                        ? 'Face Verification Failed'
                        : 'Check-in Failed'}
                    </h2>
                    <p
                      className={`text-xs ${
                        isLocationError ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'
                      } mt-2 leading-relaxed max-w-[380px] mx-auto font-medium`}
                    >
                      {errorMessage}
                    </p>
                  </div>

                  {/* Diagnostic Details Box */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-left text-xs space-y-2">
                    <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                      <span>Target Roll Number:</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{hallTicket}</span>
                    </div>
                    {isLocationError ? (
                      <>
                        <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                          <span>Requirement:</span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">Classroom / Campus Radius</span>
                        </div>
                        <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                          <span>Reason:</span>
                          <span className="font-semibold text-amber-600 dark:text-amber-400">Outside Session Geofence</span>
                        </div>
                      </>
                    ) : isFaceError ? (
                      <>
                        <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                          <span>Face Match Requirement:</span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">≥ 80% Similarity</span>
                        </div>
                        <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                          <span>Reason:</span>
                          <span className="font-semibold text-rose-600 dark:text-rose-400">Biometric Template Mismatch</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                          <span>Requirement:</span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">Valid Session Check-in</span>
                        </div>
                        <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                          <span>Reason:</span>
                          <span className="font-semibold text-rose-600 dark:text-rose-400">Verification Rejected</span>
                        </div>
                      </>
                    )}
                  </div>

                <div className="space-y-2.5">
                  <button
                    onClick={() => {
                      resetAllCheckinState();
                      setErrorMessage('');
                      if (hallTicket) {
                        setStep('location_check');
                        verifyLocation();
                      } else {
                        setStep('hall_ticket_input');
                      }
                    }}
                    className="w-full bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 font-bold py-3.5 px-4 rounded-xl text-xs uppercase tracking-wider transition font-heading flex items-center justify-center gap-2 shadow-sm"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Try Face Verification Again</span>
                  </button>

                  <button
                    onClick={handleBiometricFallback}
                    className="w-full bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-bold py-2.5 px-3 rounded-xl text-xs uppercase tracking-wider transition font-heading flex items-center justify-center gap-1.5"
                  >
                    <Fingerprint className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Use Touch ID Fallback</span>
                  </button>

                  <button
                    onClick={() => {
                      resetAllCheckinState();
                      setStep('hall_ticket_input');
                      setErrorMessage('');
                    }}
                    className="w-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold py-2.5 px-4 rounded-xl text-xs uppercase tracking-wider transition font-heading flex items-center justify-center gap-2 border border-slate-200 dark:border-slate-700"
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>Change Roll Number</span>
                  </button>
                </div>
              </div>
            );
          })()}

          </div>
        )}

        {/* ════════ MODE 2: SELF-SERVICE ATTENDANCE CHECKER ════════ */}
        {mode === 'check_attendance' && (
          <div className="space-y-6">
            <div className="space-y-4">
              <div className="text-left space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider font-heading">
                  Enter Roll Number / Hall Ticket
                </label>
                <div className="relative">
                  <Search className="w-5 h-5 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={checkHallTicket}
                    onChange={(e) => {
                      setCheckHallTicket(e.target.value.toUpperCase());
                      setStudentReport(null);
                      setCheckError('');
                    }}
                    placeholder="e.g. 24M61A6601"
                    maxLength={12}
                    disabled={isLoadingReport}
                    className="w-full pl-11 pr-4 py-3.5 bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono text-base font-bold placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white transition-all tracking-wider uppercase"
                    autoFocus
                  />
                </div>
                {checkError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1 mt-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{checkError}</span>
                  </p>
                )}
              </div>

              {isLoadingReport ? <p role="status">Loading attendance…</p>
                : /^[2][0-9A-Z]{8,9}$/.test(checkHallTicket.trim()) &&
                  <GoogleVerification onCredential={handleCheckAttendance} />}
            </div>

            {/* Attendance Report Card */}
            {studentReport && (
              <div className="space-y-4 text-left border-t border-slate-200 dark:border-slate-800 pt-5">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between">
                  <div>
                    <span className="text-base font-extrabold text-slate-900 dark:text-white font-heading block">
                      {studentReport.studentName || `Student (${checkHallTicket})`}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block font-mono mt-0.5">
                      {checkHallTicket} • {studentReport.branch || "CSE"} (Sec {studentReport.section || "A"})
                    </span>
                    {studentReport.email && (
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 block font-mono">
                        {studentReport.email}
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider inline-block ${
                      studentReport.complianceStatus === 'eligible' || (studentReport.attendancePercentage ?? 0) >= 75
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                        : studentReport.complianceStatus === 'condonation' || (studentReport.attendancePercentage ?? 0) >= 65
                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                    }`}>
                      {studentReport.complianceLabel || ((studentReport.attendancePercentage ?? 0) >= 75 ? 'Eligible' : 'Shortage')}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 font-semibold uppercase block">Attended</span>
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white">{studentReport.totalSessionsAttended ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 font-semibold uppercase block">Total Sessions</span>
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white">{studentReport.totalSessionsConducted ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 font-semibold uppercase block">Percentage</span>
                    <span className={`text-lg font-extrabold ${
                      (studentReport.attendancePercentage ?? 0) >= 75
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : (studentReport.attendancePercentage ?? 0) >= 65
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}>{studentReport.attendancePercentage ?? 0}%</span>
                  </div>
                </div>

                {/* Session Records History */}
                {studentReport.records && studentReport.records.length > 0 && (
                  <div className="mt-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 block">
                      Recent Attendance Records ({studentReport.records.length})
                    </span>
                    <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1 text-xs">
                      {studentReport.records.slice(0, 10).map((rec: any, idx: number) => (
                        <div key={rec.id || idx} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between">
                          <div>
                            <span className="font-semibold text-slate-900 dark:text-white block">
                              {rec.session_title || rec.sessionTitle || "Academic Session"}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {new Date(rec.marked_at || rec.markedAt).toLocaleString()}
                            </span>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            rec.status === 'present' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/10 text-rose-600'
                          }`}>
                            {rec.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

      </section>

      {/* Footer */}
      {!sessionToken && <footer className="w-full max-w-xl text-center py-4 text-[11px] text-slate-400 font-medium">
        Smart Attend • SBIT Institution Attendance System
      </footer>}

    </div>
  );
};
