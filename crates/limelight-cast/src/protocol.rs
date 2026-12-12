//! Cast v2 framing: a 4-byte big-endian length followed by a protobuf `CastMessage`.
//! Only the six string-payload fields are used, so they are encoded by hand.

pub const NS_CONNECTION: &str = "urn:x-cast:com.google.cast.tp.connection";
pub const NS_HEARTBEAT: &str = "urn:x-cast:com.google.cast.tp.heartbeat";
pub const NS_RECEIVER: &str = "urn:x-cast:com.google.cast.receiver";
pub const NS_MEDIA: &str = "urn:x-cast:com.google.cast.media";

/// Upper bound for one incoming frame; real status messages are a few KiB.
pub const MAX_FRAME_LEN: usize = 64 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CastMessage {
    pub source: String,
    pub destination: String,
    pub namespace: String,
    pub payload: String,
}

impl CastMessage {
    pub fn new(source: &str, destination: &str, namespace: &str, payload: String) -> Self {
        Self {
            source: source.to_owned(),
            destination: destination.to_owned(),
            namespace: namespace.to_owned(),
            payload,
        }
    }

    /// Length-prefixed wire bytes.
    pub fn encode(&self) -> Vec<u8> {
        let mut body = Vec::with_capacity(64 + self.payload.len());
        put_varint_field(&mut body, 1, 0); // protocol_version = CASTV2_1_0 (proto2 required)
        put_str_field(&mut body, 2, &self.source);
        put_str_field(&mut body, 3, &self.destination);
        put_str_field(&mut body, 4, &self.namespace);
        put_varint_field(&mut body, 5, 0); // payload_type = STRING
        put_str_field(&mut body, 6, &self.payload);
        let mut out = Vec::with_capacity(4 + body.len());
        out.extend_from_slice(&(body.len() as u32).to_be_bytes());
        out.extend_from_slice(&body);
        out
    }

    /// Parses a frame body (without the length prefix). Unknown fields are skipped.
    pub fn decode(mut buf: &[u8]) -> Option<Self> {
        let mut msg = Self::new("", "", "", String::new());
        while !buf.is_empty() {
            let key = take_varint(&mut buf)?;
            let field = key >> 3;
            match key & 7 {
                0 => {
                    take_varint(&mut buf)?;
                }
                2 => {
                    let len = usize::try_from(take_varint(&mut buf)?).ok()?;
                    if len > buf.len() {
                        return None;
                    }
                    let (bytes, rest) = buf.split_at(len);
                    buf = rest;
                    let text = || String::from_utf8_lossy(bytes).into_owned();
                    match field {
                        2 => msg.source = text(),
                        3 => msg.destination = text(),
                        4 => msg.namespace = text(),
                        6 => msg.payload = text(),
                        _ => {}
                    }
                }
                5 => buf = buf.get(4..)?,
                1 => buf = buf.get(8..)?,
                _ => return None,
            }
        }
        Some(msg)
    }
}

fn put_varint(out: &mut Vec<u8>, mut v: u64) {
    while v >= 0x80 {
        out.push((v as u8) | 0x80);
        v >>= 7;
    }
    out.push(v as u8);
}

fn put_varint_field(out: &mut Vec<u8>, field: u64, v: u64) {
    put_varint(out, field << 3);
    put_varint(out, v);
}

fn put_str_field(out: &mut Vec<u8>, field: u64, s: &str) {
    put_varint(out, (field << 3) | 2);
    put_varint(out, s.len() as u64);
    out.extend_from_slice(s.as_bytes());
}

fn take_varint(buf: &mut &[u8]) -> Option<u64> {
    let mut v = 0u64;
    for shift in (0..64).step_by(7) {
        let (&b, rest) = buf.split_first()?;
        *buf = rest;
        v |= u64::from(b & 0x7f) << shift;
        if b & 0x80 == 0 {
            return Some(v);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_a_message() {
        let msg = CastMessage::new(
            "sender-0",
            "receiver-0",
            NS_RECEIVER,
            r#"{"type":"GET_STATUS"}"#.into(),
        );
        let wire = msg.encode();
        let len = u32::from_be_bytes(wire[..4].try_into().unwrap()) as usize;
        assert_eq!(len, wire.len() - 4);
        assert_eq!(CastMessage::decode(&wire[4..]), Some(msg));
    }

    #[test]
    fn rejects_truncated_and_skips_unknown_fields() {
        assert_eq!(CastMessage::decode(&[0x12, 0x05, b'a']), None);
        // field 7 (payload_binary) followed by field 4
        let body = [0x3a, 0x01, 0xff, 0x22, 0x01, b'n'];
        assert_eq!(CastMessage::decode(&body).unwrap().namespace, "n");
    }
}
