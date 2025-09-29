(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-EVENT-ID u101)
(define-constant ERR-INVALID-DATA-HASH u102)
(define-constant ERR-INVALID-COORDS u103)
(define-constant ERR-INVALID-AREA u104)
(define-constant ERR-INVALID-SEVERITY u105)
(define-constant ERR-INVALID-TIMESTAMP u106)
(define-constant ERR-INVALID-SATELLITE-SOURCE u107)
(define-constant ERR-INVALID-CONFIDENCE u108)
(define-constant ERR-INVALID-REGION u109)
(define-constant ERR-EVENT-ALREADY-EXISTS u110)
(define-constant ERR-EVENT-NOT-FOUND u111)
(define-constant ERR-INVALID-UPDATE-PARAM u112)
(define-constant ERR-UPDATE-NOT-ALLOWED u113)
(define-constant ERR-MAX-EVENTS-EXCEEDED u114)
(define-constant ERR-INVALID-STATUS u115)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u116)
(define-constant ERR-INVALID-MAX-EVENTS u117)
(define-constant ERR-INVALID-CREATION-FEE u118)
(define-constant ERR-INVALID-ORACLE u119)
(define-constant ERR-INVALID-VERIFIER u120)

(define-data-var next-event-id uint u0)
(define-data-var max-events uint u100000)
(define-data-var creation-fee uint u500)
(define-data-var authority-contract (optional principal) none)
(define-data-var oracle-principal (optional principal) none)
(define-data-var verifier-principal (optional principal) none)

(define-map events
  uint
  {
    data-hash: (buff 32),
    coords: {lat: int, long: int},
    area: uint,
    severity: uint,
    timestamp: uint,
    satellite-source: (string-ascii 50),
    confidence: uint,
    region: (string-utf8 100),
    status: bool,
    verifier: principal
  }
)

(define-map events-by-region
  (string-utf8 100)
  (list 1000 uint)
)

(define-map event-updates
  uint
  {
    update-severity: uint,
    update-confidence: uint,
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-event (id uint))
  (map-get? events id)
)

(define-read-only (get-event-updates (id uint))
  (map-get? event-updates id)
)

(define-read-only (get-events-by-region (region (string-utf8 100)))
  (default-to (list) (map-get? events-by-region region))
)

(define-read-only (is-event-registered (data-hash (buff 32)))
  (is-some (fold check-hash (keys events) none))
)

(define-private (check-hash (id uint) (acc (optional uint)))
  (match acc
    found found
    (match (map-get? events id)
      event (if (is-eq (get data-hash event) data-hash) (some id) none)
      none
    )
  )
)

(define-private (validate-data-hash (hash (buff 32)))
  (if (is-eq (len hash) u32)
    (ok true)
    (err ERR-INVALID-DATA-HASH)
  )
)

(define-private (validate-coords (coords {lat: int, long: int}))
  (if (and (>= (get lat coords) -90) (<= (get lat coords) 90) (>= (get long coords) -180) (<= (get long coords) 180))
    (ok true)
    (err ERR-INVALID-COORDS)
  )
)

(define-private (validate-area (area uint))
  (if (> area u0)
    (ok true)
    (err ERR-INVALID-AREA)
  )
)

(define-private (validate-severity (severity uint))
  (if (and (>= severity u1) (<= severity u10))
    (ok true)
    (err ERR-INVALID-SEVERITY)
  )
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP)
  )
)

(define-private (validate-satellite-source (source (string-ascii 50)))
  (if (and (> (len source) u0) (<= (len source) u50))
    (ok true)
    (err ERR-INVALID-SATELLITE-SOURCE)
  )
)

(define-private (validate-confidence (conf uint))
  (if (and (>= conf u0) (<= conf u100))
    (ok true)
    (err ERR-INVALID-CONFIDENCE)
  )
)

(define-private (validate-region (region (string-utf8 100)))
  (if (and (> (len region) u0) (<= (len region) u100))
    (ok true)
    (err ERR-INVALID-REGION)
  )
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
    (ok true)
    (err ERR-NOT-AUTHORIZED)
  )
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-oracle-principal (oracle principal))
  (begin
    (try! (validate-principal oracle))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (asserts! (is-eq tx-sender (unwrap! (var-get authority-contract) (err ERR-AUTHORITY-NOT-VERIFIED))) (err ERR-NOT-AUTHORIZED))
    (var-set oracle-principal (some oracle))
    (ok true)
  )
)

(define-public (set-verifier-principal (verifier principal))
  (begin
    (try! (validate-principal verifier))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (asserts! (is-eq tx-sender (unwrap! (var-get authority-contract) (err ERR-AUTHORITY-NOT-VERIFIED))) (err ERR-NOT-AUTHORIZED))
    (var-set verifier-principal (some verifier))
    (ok true)
  )
)

(define-public (set-max-events (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-MAX-EVENTS))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (asserts! (is-eq tx-sender (unwrap! (var-get authority-contract) (err ERR-AUTHORITY-NOT-VERIFIED))) (err ERR-NOT-AUTHORIZED))
    (var-set max-events new-max)
    (ok true)
  )
)

(define-public (set-creation-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-CREATION-FEE))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (asserts! (is-eq tx-sender (unwrap! (var-get authority-contract) (err ERR-AUTHORITY-NOT-VERIFIED))) (err ERR-NOT-AUTHORIZED))
    (var-set creation-fee new-fee)
    (ok true)
  )
)

(define-public (log-event
  (data-hash (buff 32))
  (coords {lat: int, long: int})
  (area uint)
  (severity uint)
  (satellite-source (string-ascii 50))
  (confidence uint)
  (region (string-utf8 100))
)
  (let (
    (next-id (var-get next-event-id))
    (current-max (var-get max-events))
    (authority (var-get authority-contract))
    (oracle (var-get oracle-principal))
  )
    (asserts! (< next-id current-max) (err ERR-MAX-EVENTS-EXCEEDED))
    (asserts! (is-eq tx-sender (unwrap! oracle (err ERR-INVALID-ORACLE))) (err ERR-NOT-AUTHORIZED))
    (try! (validate-data-hash data-hash))
    (try! (validate-coords coords))
    (try! (validate-area area))
    (try! (validate-severity severity))
    (try! (validate-satellite-source satellite-source))
    (try! (validate-confidence confidence))
    (try! (validate-region region))
    (asserts! (is-none (fold check-hash (keys events) none)) (err ERR-EVENT-ALREADY-EXISTS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get creation-fee) tx-sender authority-recipient))
    )
    (map-set events next-id
      {
        data-hash: data-hash,
        coords: coords,
        area: area,
        severity: severity,
        timestamp: block-height,
        satellite-source: satellite-source,
        confidence: confidence,
        region: region,
        status: true,
        verifier: tx-sender
      }
    )
    (map-set events-by-region region
      (unwrap! (as-max-len? (append (default-to (list) (map-get? events-by-region region)) next-id) u1000) (err ERR-INVALID-REGION))
    )
    (var-set next-event-id (+ next-id u1))
    (print { event: "deforestation-logged", id: next-id })
    (ok next-id)
  )
)

(define-public (update-event
  (event-id uint)
  (update-severity uint)
  (update-confidence uint)
)
  (let ((event (map-get? events event-id)))
    (match event
      e
        (begin
          (asserts! (is-eq (get verifier e) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-severity update-severity))
          (try! (validate-confidence update-confidence))
          (map-set events event-id
            {
              data-hash: (get data-hash e),
              coords: (get coords e),
              area: (get area e),
              severity: update-severity,
              timestamp: block-height,
              satellite-source: (get satellite-source e),
              confidence: update-confidence,
              region: (get region e),
              status: (get status e),
              verifier: (get verifier e)
            }
          )
          (map-set event-updates event-id
            {
              update-severity: update-severity,
              update-confidence: update-confidence,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "deforestation-updated", id: event-id })
          (ok true)
        )
      (err ERR-EVENT-NOT-FOUND)
    )
  )
)

(define-public (get-event-count)
  (ok (var-get next-event-id))
)

(define-public (check-event-existence (data-hash (buff 32)))
  (ok (is-some (fold check-hash (keys events) none)))
)