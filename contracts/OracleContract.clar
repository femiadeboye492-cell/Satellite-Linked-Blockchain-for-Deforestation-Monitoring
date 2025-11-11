;; OracleContract.clar
;; Core oracle for submitting and verifying satellite deforestation data

(define-constant CONTRACT-OWNER tx-sender)
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-DATA-ALREADY-SUBMITTED u101)
(define-constant ERR-INVALID-COORDINATES u102)
(define-constant ERR-INVALID-AREA u103)
(define-constant ERR-INVALID-TIMESTAMP u104)
(define-constant ERR-INSUFFICIENT-SIGNATURES u105)
(define-constant ERR-ORACLE-NOT-REGISTERED u106)
(define-constant ERR-QUORUM-NOT-MET u107)
(define-constant ERR-DATA-EXPIRED u108)
(define-constant ERR-INVALID-DATA-HASH u109)
(define-constant ERR-THRESHOLD-TOO-LOW u110)
(define-constant MIN-ORACLES u3)
(define-constant QUORUM-RATIO u67)
(define-constant DATA-EXPIRY-BLOCKS u144)

(define-data-var oracle-quorum-threshold uint u0)
(define-data-var next-submission-id uint u0)
(define-data-var total-oracles uint u0)

(define-map oracles
  principal
  { active: bool, stake: uint, last-active: uint })

(define-map submissions
  uint
  { data-hash: (buff 32),
    latitude: uint,
    longitude: uint,
    area-hectares: uint,
    timestamp: uint,
    submitter: principal,
    status: (string-ascii 20) })

(define-map signatures
  { submission-id: uint, oracle: principal }
  { signed: bool, block: uint })

(define-map signature-counts uint uint)

(define-map data-hash-index
  (buff 32)
  uint)

(define-read-only (get-submission (id uint))
  (map-get? submissions id))

(define-read-only (get-oracle (oracle principal))
  (map-get? oracles oracle))

(define-read-only (is-oracle-active (oracle principal))
  (match (map-get? oracles oracle)
    info (get active info)
    false))

(define-read-only (get-quorum-threshold)
  (ok (var-get oracle-quorum-threshold)))

(define-read-only (get-total-oracles)
  (ok (var-get total-oracles)))

(define-read-only (has-signed (submission-id uint) (oracle principal))
  (match (map-get? signatures { submission-id: submission-id, oracle: oracle })
    sig (get signed sig)
    false))

(define-private (validate-coordinates (lat uint) (lon uint))
  (and (>= lat u0) (<= lat u90000000) (>= lon u0) (<= lon u180000000)))

(define-private (validate-area (area uint))
  (> area u0))

(define-private (validate-timestamp (ts uint))
  (and (>= ts (- block-height DATA-EXPIRY-BLOCKS)) (<= ts (+ block-height u10))))

(define-private (calculate-quorum)
  (let ((total (var-get total-oracles))
        (num (* total QUORUM-RATIO)))
    (if (is-eq total u0)
        u0
        (/ (+ num u99) u100))))

(define-public (register-oracle (stake-amount uint))
  (let ((sender tx-sender))
    (asserts! (> stake-amount u0) (err ERR-INVALID-AREA))
    (asserts! (is-none (map-get? oracles sender)) (err ERR-ORACLE-NOT-REGISTERED))
    (try! (stx-transfer? stake-amount sender (as-contract tx-sender)))
    (map-set oracles sender
      { active: true, stake: stake-amount, last-active: block-height })
    (var-set total-oracles (+ (var-get total-oracles) u1))
    (var-set oracle-quorum-threshold (calculate-quorum))
    (ok true)))

(define-public (deregister-oracle)
  (let ((sender tx-sender)
        (oracle-data (unwrap! (map-get? oracles sender) (err ERR-ORACLE-NOT-REGISTERED))))
    (asserts! (get active oracle-data) (err ERR-NOT-AUTHORIZED))
    (map-set oracles sender
      (merge oracle-data { active: false }))
    (var-set total-oracles (- (var-get total-oracles) u1))
    (var-set oracle-quorum-threshold (calculate-quorum))
    (try! (as-contract (stx-transfer? (get stake oracle-data) tx-sender sender)))
    (ok true)))

(define-public (submit-data
    (data-hash (buff 32))
    (latitude uint)
    (longitude uint)
    (area-hectares uint)
    (timestamp uint))
  (let ((submission-id (var-get next-submission-id))
        (sender tx-sender))
    (asserts! (is-oracle-active sender) (err ERR-ORACLE-NOT-REGISTERED))
    (asserts! (is-none (map-get? data-hash-index data-hash)) (err ERR-DATA-ALREADY-SUBMITTED))
    (asserts! (validate-coordinates latitude longitude) (err ERR-INVALID-COORDINATES))
    (asserts! (validate-area area-hectares) (err ERR-INVALID-AREA))
    (asserts! (validate-timestamp timestamp) (err ERR-INVALID-TIMESTAMP))
    (map-set submissions submission-id
      { data-hash: data-hash,
        latitude: latitude,
        longitude: longitude,
        area-hectares: area-hectares,
        timestamp: timestamp,
        submitter: sender,
        status: "pending" })
    (map-set data-hash-index data-hash submission-id)
    (map-set signatures
      { submission-id: submission-id, oracle: sender }
      { signed: true, block: block-height })
    (map-set signature-counts submission-id u1)
    (var-set next-submission-id (+ submission-id u1))
    (print { event: "data-submitted", id: submission-id, hash: data-hash })
    (ok submission-id)))

(define-public (sign-submission (submission-id uint))
  (let ((sender tx-sender)
        (submission (unwrap! (map-get? submissions submission-id) (err ERR-INVALID-DATA-HASH)))
        (existing-sig (map-get? signatures { submission-id: submission-id, oracle: sender }))
        (current-count (default-to u0 (map-get? signature-counts submission-id)))
        (quorum (var-get oracle-quorum-threshold)))
    (asserts! (is-oracle-active sender) (err ERR-ORACLE-NOT-REGISTERED))
    (asserts! (is-eq (get status submission) "pending") (err ERR-DATA-ALREADY-SUBMITTED))
    (asserts! (is-none existing-sig) (err ERR-DATA-ALREADY-SUBMITTED))
    (map-set signatures
      { submission-id: submission-id, oracle: sender }
      { signed: true, block: block-height })
    (let ((new-count (+ current-count u1)))
      (map-set signature-counts submission-id new-count)
      (if (>= new-count quorum)
          (begin
            (map-set submissions submission-id
              (merge submission { status: "verified" }))
            (print { event: "data-verified", id: submission-id })
            (ok true))
          (ok false)))))

(define-public (update-oracle-stake (new-stake uint))
  (let ((sender tx-sender)
        (current (unwrap! (map-get? oracles sender) (err ERR-ORACLE-NOT-REGISTERED)))
        (current-stake (get stake current)))
    (asserts! (get active current) (err ERR-NOT-AUTHORIZED))
    (asserts! (> new-stake u0) (err ERR-INVALID-AREA))
    (if (> new-stake current-stake)
        (try! (stx-transfer? (- new-stake current-stake) sender (as-contract tx-sender)))
        (try! (as-contract (stx-transfer? (- current-stake new-stake) tx-sender sender))))
    (map-set oracles sender
      (merge current { stake: new-stake, last-active: block-height }))
    (ok true)))

(define-public (set-quorum-ratio (new-ratio uint))
  (begin
    (asserts! (is-eq tx-sender CONTRACT-OWNER) (err ERR-NOT-AUTHORIZED))
    (asserts! (and (>= new-ratio u51) (<= new-ratio u100)) (err ERR-THRESHOLD-TOO-LOW))
    (let ((total (var-get total-oracles))
          (num (* total new-ratio)))
      (var-set oracle-quorum-threshold (/ (+ num u99) u100)))
    (ok true)))