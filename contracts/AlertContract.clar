;; contracts/AlertContract.clar

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-THRESHOLD u101)
(define-constant ERR-INVALID-SEVERITY u102)
(define-constant ERR-ALERT-ALREADY-ISSUED u103)
(define-constant ERR-SUBSCRIBER-NOT-FOUND u104)
(define-constant ERR-INVALID-TIMESTAMP u105)
(define-constant ERR-ORACLE-NOT-VERIFIED u106)
(define-constant ERR-LOG-NOT-FOUND u107)
(define-constant ERR-MAX-SUBSCRIBERS-EXCEEDED u108)
(define-constant ERR-INVALID-REGION u109)
(define-constant ERR-INVALID-ALERT-TYPE u110)
(define-constant ERR-INVALID-PRIORITY u111)
(define-constant ERR-SUBSCRIPTION-EXPIRED u112)
(define-constant ERR-INVALID-MESSAGE-LENGTH u113)

(define-data-var next-alert-id uint u0)
(define-data-var default-threshold uint u10)
(define-data-var max-subscribers uint u1000)
(define-data-var oracle-contract (optional principal) none)
(define-data-var log-contract (optional principal) none)

(define-map alerts
  uint
  {
    alert-id: uint,
    event-id: uint,
    threshold-exceeded: bool,
    severity: uint,
    region: (string-utf8 50),
    timestamp: uint,
    alert-type: (string-utf8 20),
    priority: uint,
    issued: bool
  }
)

(define-map subscribers
  principal
  {
    subscriber: principal,
    regions: (list 10 (string-utf8 50)),
    alert-types: (list 5 (string-utf8 20)),
    expiration: uint,
    active: bool
  }
)

(define-map issued-alerts
  (tuple (event-id uint) (subscriber principal))
  bool
)

(define-read-only (get-alert (id uint))
  (map-get? alerts id)
)

(define-read-only (get-subscriber (user principal))
  (map-get? subscribers user)
)

(define-read-only (is-alert-issued (event-id uint) (user principal))
  (map-get? issued-alerts { event-id: event-id, subscriber: user })
)

(define-read-only (get-alert-count)
  (var-get next-alert-id)
)

(define-private (validate-threshold (thresh uint))
  (if (and (> thresh u0) (<= thresh u1000))
      (ok true)
      (err ERR-INVALID-THRESHOLD))
)

(define-private (validate-severity (sev uint))
  (if (<= sev u5)
      (ok true)
      (err ERR-INVALID-SEVERITY))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-region (reg (string-utf8 50)))
  (if (and (> (len reg) u0) (<= (len reg) u50))
      (ok true)
      (err ERR-INVALID-REGION))
)

(define-private (validate-alert-type (typ (string-utf8 20)))
  (if (or (is-eq typ "deforestation") (is-eq typ "fire") (is-eq typ "illegal-logging"))
      (ok true)
      (err ERR-INVALID-ALERT-TYPE))
)

(define-private (validate-priority (pri uint))
  (if (<= pri u3)
      (ok true)
      (err ERR-INVALID-PRIORITY))
)

(define-private (validate-message-length (msg (string-utf8 200)))
  (if (<= (len msg) u200)
      (ok true)
      (err ERR-INVALID-MESSAGE-LENGTH))
)

(define-private (validate-oracle (caller principal))
  (if (or (is-some (var-get oracle-contract)) (is-eq caller tx-sender))
      (ok true)
      (err ERR-ORACLE-NOT-VERIFIED))
)

(define-private (validate-log-contract (log-principal principal))
  (if (is-eq log-principal (unwrap! (var-get log-contract) (err u0)))
      (ok true)
      (err ERR-LOG-NOT-FOUND))
)

(define-public (set-oracle-contract (oracle-principal principal))
  (begin
    (asserts! (is-none (var-get oracle-contract)) (err ERR-ORACLE-NOT-VERIFIED))
    (var-set oracle-contract (some oracle-principal))
    (ok true)
  )
)

(define-public (set-log-contract (log-principal principal))
  (begin
    (asserts! (is-none (var-get log-contract)) (err ERR-LOG-NOT-FOUND))
    (var-set log-contract (some log-principal))
    (ok true)
  )
)

(define-public (set-default-threshold (new-thresh uint))
  (begin
    (try! (validate-threshold new-thresh))
    (var-set default-threshold new-thresh)
    (ok true)
  )
)

(define-public (subscribe-to-alerts
  (regions (list 10 (string-utf8 50)))
  (alert-types (list 5 (string-utf8 20)))
  (duration uint)
)
  (let (
        (expiration (+ block-height duration))
        (subscriber-count (fold count-subscribers subscribers u0))
      )
    (asserts! (< subscriber-count (var-get max-subscribers)) (err ERR-MAX-SUBSCRIBERS-EXCEEDED))
    (map-set subscribers tx-sender
      {
        subscriber: tx-sender,
        regions: regions,
        alert-types: alert-types,
        expiration: expiration,
        active: true
      }
    )
    (ok true)
  )
  (where
    (define-private count-subscribers (sub-map (list 10 principal))
      (+ u1 (len sub-map))
    )
  )
)

(define-public (check-threshold (event-id uint) (custom-threshold (optional uint)))
  (let (
        (threshold (match custom-threshold some-val some-val (var-get default-threshold)))
        (log-data (contract-call? (unwrap! (var-get log-contract) (err ERR-LOG-NOT-FOUND)) get-log event-id))
      )
    (match log-data
      log
        (let (
              (area (get area log))
              (severity (get severity log))
            )
          (try! (validate-severity severity))
          (if (> area threshold)
              (ok { exceeded: true, severity: severity })
              (ok { exceeded: false, severity: severity })
          )
        )
      (err ERR-LOG-NOT-FOUND)
    )
  )
)

(define-public (issue-alert
  (event-id uint)
  (region (string-utf8 50))
  (alert-type (string-utf8 20))
  (priority uint)
  (message (string-utf8 200))
)
  (let (
        (next-id (var-get next-alert-id))
        (caller-valid (try! (validate-oracle tx-sender)))
        (reg-valid (try! (validate-region region)))
        (type-valid (try! (validate-alert-type alert-type)))
        (pri-valid (try! (validate-priority priority)))
        (msg-valid (try! (validate-message-length message)))
        (threshold-check (try! (check-threshold event-id none)))
      )
    (asserts! (get exceeded threshold-check) (err ERR-INVALID-THRESHOLD))
    (asserts! (not (is-some (map-get? alerts next-id))) (err ERR-ALERT-ALREADY-ISSUED))
    (map-set alerts next-id
      {
        alert-id: next-id,
        event-id: event-id,
        threshold-exceeded: true,
        severity: (get severity threshold-check),
        region: region,
        timestamp: block-height,
        alert-type: alert-type,
        priority: priority,
        issued: true
      }
    )
    (map-fold notify-subscribers subscribers next-id message)
    (var-set next-alert-id (+ next-id u1))
    (print { event: "alert-issued", id: next-id })
    (ok next-id)
  )
  (where
    (define-private notify-subscribers (sub-map principal alert-id (string-utf8 200))
      (let (
            (sub (map-get? subscribers principal))
          )
        (match sub
          s
            (if (and (get active s) (<= (get expiration s) block-height))
                (begin
                  (asserts! (not (get-subscription-expired s)) (err ERR-SUBSCRIPTION-EXPIRED))
                  (if (or (contains (get regions s) region) (contains (get alert-types s) alert-type))
                      (begin
                        (map-set issued-alerts { event-id: event-id, subscriber: principal } true)
                        (print { notification: message, to: principal })
                      )
                      (ok true)
                  )
                )
                (ok true)
            )
          (ok true)
        )
      )
    )
    (define-private contains (lst (list 10 (string-utf8 50)) (string-utf8 50))
      (is-some (index-of lst val))
    )
    (define-private get-subscription-expired (sub { expiration: uint })
      (> (get expiration sub) block-height)
    )
  )
)

(define-public (unsubscribe (user principal))
  (let ((sub (map-get? subscribers user)))
    (match sub
      s
        (begin
          (map-set subscribers user
            {
              subscriber: user,
              regions: (get regions s),
              alert-types: (get alert-types s),
              expiration: (get expiration s),
              active: false
            }
          )
          (ok true)
        )
      (err ERR-SUBSCRIBER-NOT-FOUND)
    )
  )
)

(define-public (get-subscriber-alerts (user principal))
  (ok (filter filter-issued-alerts (list 100 { user: user, issued: true })))
  (where
    (define-private filter-issued-alerts (alert-list (list 100 uint))
      (fold filter-map alerts u0)
    )
  )
)