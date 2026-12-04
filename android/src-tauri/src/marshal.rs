use super::rgss::LIMIT;

#[derive(Clone, Copy, PartialEq)]
pub(super) enum Value {
    Nil,
    Bool(bool),
    Int(i32),
    Ref(usize),
}

pub(super) enum Data {
    String(Vec<u8>),
    Symbol(Vec<u8>),
    Big(u8, Vec<u8>),
    Float(Vec<u8>),
    Array(Vec<Value>),
    Hash(Vec<(Value, Value)>, Option<Value>),
}

struct Object {
    data: Data,
    attrs: Vec<(Value, Value)>,
}

#[derive(Default)]
pub(super) struct Table {
    entries: Vec<Object>,
}

impl Table {
    pub fn add(&mut self, data: Data) -> Value {
        let id = self.entries.len();
        self.entries.push(Object {
            data,
            attrs: Vec::new(),
        });
        Value::Ref(id)
    }

    pub fn data(&self, value: Value) -> Option<&Data> {
        if let Value::Ref(id) = value {
            Some(&self.entries[id].data)
        } else {
            None
        }
    }

    pub fn array_mut(&mut self, value: Value) -> Option<&mut Vec<Value>> {
        let Value::Ref(id) = value else { return None };
        if let Data::Array(rows) = &mut self.entries[id].data {
            Some(rows)
        } else {
            None
        }
    }

    pub fn string(&self, value: Value) -> Option<&[u8]> {
        if let Some(Data::String(bytes)) = self.data(value) {
            Some(bytes)
        } else {
            None
        }
    }

    pub fn decode(bytes: &[u8]) -> Result<(Self, Value), String> {
        if bytes.len() > LIMIT {
            return Err("Scripts RGSS trop volumineux.".into());
        }
        let input = bytes
            .strip_prefix(&[4, 8])
            .ok_or("En-tête Marshal 4.8 absent.")?;
        let mut reader = Reader {
            input,
            table: Self::default(),
            objects: Vec::new(),
            symbols: Vec::new(),
            count: 0,
        };
        let root = reader.value(0)?;
        if !reader.input.is_empty() {
            return Err("Données supplémentaires après les scripts.".into());
        }
        Ok((reader.table, root))
    }

    pub fn encode(&self, root: Value) -> Result<Vec<u8>, String> {
        let mut writer = Writer {
            table: self,
            indices: vec![None; self.entries.len()],
            objects: 0,
            symbols: 0,
            out: vec![4, 8],
        };
        writer.value(root, 0)?;
        if writer.out.len() > LIMIT {
            return Err("Scripts modifiés trop volumineux.".into());
        }
        Ok(writer.out)
    }
}

struct Reader<'a> {
    input: &'a [u8],
    table: Table,
    objects: Vec<Value>,
    symbols: Vec<Value>,
    count: usize,
}

impl Reader<'_> {
    fn take(&mut self, n: usize) -> Result<&[u8], String> {
        let (bytes, rest) = self
            .input
            .split_at_checked(n)
            .ok_or("Scripts Marshal tronqués.")?;
        self.input = rest;
        Ok(bytes)
    }

    fn byte(&mut self) -> Result<u8, String> {
        Ok(self.take(1)?[0])
    }

    fn integer(&mut self) -> Result<i32, String> {
        let c = self.byte()? as i8;
        match c {
            0 => Ok(0),
            5..=127 => Ok(i32::from(c) - 5),
            -128..=-5 => Ok(i32::from(c) + 5),
            _ => {
                let mut bytes = if c < 0 { [255; 4] } else { [0; 4] };
                let len = c.unsigned_abs() as usize;
                bytes[..len].copy_from_slice(self.take(len)?);
                Ok(i32::from_le_bytes(bytes))
            }
        }
    }

    fn size(&mut self, max: usize) -> Result<usize, String> {
        let n = self.integer()? as usize;
        if n > max {
            return Err("Taille Marshal invalide.".into());
        }
        Ok(n)
    }

    fn pairs(&mut self, n: usize, depth: usize) -> Result<Vec<(Value, Value)>, String> {
        (0..n)
            .map(|_| Ok((self.value(depth + 1)?, self.value(depth + 1)?)))
            .collect()
    }

    fn value(&mut self, depth: usize) -> Result<Value, String> {
        self.count += 1;
        if depth > 64 || self.count > 200_000 {
            return Err("Scripts Marshal trop complexes.".into());
        }
        let tag = self.byte()?;
        match tag {
            b'0' => return Ok(Value::Nil),
            b'T' | b'F' => return Ok(Value::Bool(tag == b'T')),
            b'i' => return Ok(Value::Int(self.integer()?)),
            b'@' | b';' => {
                let n = self.integer()? as usize;
                let indices = if tag == b'@' {
                    &self.objects
                } else {
                    &self.symbols
                };
                return indices
                    .get(n)
                    .copied()
                    .ok_or("Référence Marshal invalide.".into());
            }
            b'I' => {
                let value = self.value(depth + 1)?;
                let Value::Ref(id) = value else {
                    return Err("Attributs Marshal invalides.".into());
                };
                let n = self.size(256)?;
                let attrs = self.pairs(n, depth)?;
                self.table.entries[id].attrs.extend(attrs);
                return Ok(value);
            }
            _ => {}
        }

        // Ruby numbers objects and symbols separately, before reading their children.
        let id = self.table.entries.len();
        let value = self.table.add(Data::Array(Vec::new()));
        if tag == b':' {
            self.symbols.push(value);
        } else {
            self.objects.push(value);
        }
        self.table.entries[id].data = match tag {
            b'"' | b':' | b'f' => {
                let length = self.size(LIMIT)?;
                let bytes = self.take(length)?.to_vec();
                match tag {
                    b'"' => Data::String(bytes),
                    b':' => Data::Symbol(bytes),
                    _ => Data::Float(bytes),
                }
            }
            b'l' => {
                let sign = self.byte()?;
                if sign != b'+' && sign != b'-' {
                    return Err("Signe entier Marshal invalide.".into());
                }
                let words = self.size(512)?;
                Data::Big(sign, self.take(words * 2)?.to_vec())
            }
            b'[' => {
                let n = self.size(50_000)?;
                Data::Array(
                    (0..n)
                        .map(|_| self.value(depth + 1))
                        .collect::<Result<_, _>>()?,
                )
            }
            b'{' | b'}' => {
                let n = self.size(50_000)?;
                let pairs = self.pairs(n, depth)?;
                let default = if tag == b'}' {
                    Some(self.value(depth + 1)?)
                } else {
                    None
                };
                Data::Hash(pairs, default)
            }
            _ => return Err("Type Marshal non pris en charge dans les scripts.".into()),
        };
        Ok(value)
    }
}

fn integer(n: i32, out: &mut Vec<u8>) {
    match n {
        0 => out.push(0),
        1..=122 => out.push((n + 5) as u8),
        -123..=-1 => out.push((n - 5) as u8),
        _ => {
            let bytes = n.to_le_bytes();
            let mut len = 4;
            while len > 1 && bytes[len - 1] == if n < 0 { 255 } else { 0 } {
                len -= 1;
            }
            out.push(if n < 0 {
                (-(len as i8)) as u8
            } else {
                len as u8
            });
            out.extend_from_slice(&bytes[..len]);
        }
    }
}

struct Writer<'a> {
    table: &'a Table,
    indices: Vec<Option<i32>>,
    objects: i32,
    symbols: i32,
    out: Vec<u8>,
}

impl Writer<'_> {
    fn value(&mut self, value: Value, depth: usize) -> Result<(), String> {
        if depth > 128 {
            return Err("Scripts Marshal trop complexes.".into());
        }
        let id = match value {
            Value::Ref(id) => id,
            Value::Nil => {
                self.out.push(b'0');
                return Ok(());
            }
            Value::Bool(v) => {
                self.out.push(if v { b'T' } else { b'F' });
                return Ok(());
            }
            Value::Int(n) => {
                self.out.push(b'i');
                integer(n, &mut self.out);
                return Ok(());
            }
        };
        let object = &self.table.entries[id];
        let symbol = matches!(object.data, Data::Symbol(_));
        if let Some(index) = self.indices[id] {
            self.out.push(if symbol { b';' } else { b'@' });
            integer(index, &mut self.out);
            return Ok(());
        }
        let counter = if symbol {
            &mut self.symbols
        } else {
            &mut self.objects
        };
        self.indices[id] = Some(*counter);
        *counter += 1;
        if !object.attrs.is_empty() {
            self.out.push(b'I');
        }
        match &object.data {
            Data::String(bytes) | Data::Symbol(bytes) | Data::Float(bytes) => {
                self.out.push(match object.data {
                    Data::String(_) => b'"',
                    Data::Float(_) => b'f',
                    _ => b':',
                });
                integer(bytes.len() as i32, &mut self.out);
                self.out.extend(bytes);
            }
            Data::Big(sign, bytes) => {
                self.out.extend([b'l', *sign]);
                integer((bytes.len() / 2) as i32, &mut self.out);
                self.out.extend(bytes);
            }
            Data::Array(items) => {
                self.out.push(b'[');
                integer(items.len() as i32, &mut self.out);
                for &v in items {
                    self.value(v, depth + 1)?;
                }
            }
            Data::Hash(pairs, default) => {
                self.out.push(if default.is_some() { b'}' } else { b'{' });
                self.pairs(pairs, depth)?;
                if let Some(v) = default {
                    self.value(*v, depth + 1)?;
                }
            }
        }
        if !object.attrs.is_empty() {
            self.pairs(&object.attrs, depth)?;
        }
        Ok(())
    }

    fn pairs(&mut self, pairs: &[(Value, Value)], depth: usize) -> Result<(), String> {
        integer(pairs.len() as i32, &mut self.out);
        for &(key, value) in pairs {
            self.value(key, depth + 1)?;
            self.value(value, depth + 1)?;
        }
        Ok(())
    }
}
