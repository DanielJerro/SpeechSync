FROM golang:1.22-alpine AS builder
RUN apk add --no-cache git
WORKDIR /src
RUN git clone --depth 1 https://github.com/jech/galene.git .
RUN CGO_ENABLED=0 go build -ldflags='-s -w' -o /galene .

FROM alpine:3.20
RUN apk add --no-cache ca-certificates
COPY --from=builder /galene /usr/local/bin/galene
RUN mkdir -p /opt/galene/config /opt/galene/groups /opt/galene/recordings
WORKDIR /opt/galene
EXPOSE 8443 1194/udp
ENTRYPOINT ["/usr/local/bin/galene"]
