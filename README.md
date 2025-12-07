# README - Instaladores de Todo el Software Utilizado y Ejecutables

## Requisitos del Sistema

### Sistema Operativo
- Ubuntu 20.04 LTS o superior (recomendado)

### Requisitos de Hardware Mínimos
- **RAM**: 4 GB (8 GB recomendado)
- **Disco**: 20 GB libres (recomendado 40 GB o más)
- **Procesador**: Dual Core 2 GHz o superior (recomendado 4 núcleos)

## Software Utilizado y Dependencias

### 1. Node.js (v18 LTS o superior)

**Versión utilizada**: v18.20.0

#### Instrucciones para la instalación (Ubuntu):

1. **Agregar el repositorio y instalar Node.js**:

```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

2. **Verificación de instalación**:

```bash
node --version
npm --version
```

3. **Dependencias de Node.js**:

Después de instalar Node.js, ve a tu proyecto y ejecuta el siguiente comando para instalar las dependencias:

```bash
npm install
```

Este comando instalará todas las dependencias especificadas en el archivo `package.json`.

4. **Dependencias de `package.json`**:

Las siguientes dependencias se instalarán automáticamente con el comando `npm install`:

```json
{
  "axios": "^1.13.2",
  "bcryptjs": "^3.0.2",
  "cookie-parser": "~1.4.4",
  "cors": "^2.8.5",
  "csv-parse": "^6.1.0",
  "debug": "~2.6.9",
  "dotenv": "^17.2.3",
  "express": "^4.21.2",
  "jsonwebtoken": "^9.0.2",
  "morgan": "^1.10.1",
  "multer": "^2.0.2",
  "pg": "^8.16.3"
}
```

Las dependencias se instalarán en el directorio `node_modules/` dentro de tu proyecto.

### 2. PostgreSQL (v13 o superior)

**Versión utilizada**: v13.14

#### Instrucciones para la instalación (Ubuntu):

1. **Instalar PostgreSQL**:

```bash
sudo apt update
sudo apt install postgresql postgresql-contrib
```

2. **Verificación de instalación**:

```bash
psql --version
```

3. **Configurar PostgreSQL** (si no usas Docker para gestionar la base de datos):

Crea la base de datos y el usuario, si es necesario:

```bash
sudo -u postgres psql
CREATE DATABASE bienestar_db;
CREATE USER bienestar_user WITH PASSWORD 'tu_password';
GRANT ALL PRIVILEGES ON DATABASE bienestar_db TO bienestar_user;
```

**Nota**: Si estás utilizando Docker para gestionar PostgreSQL, este paso no es necesario, ya que Docker se encargará de crear la base de datos y el usuario.

### 3. Docker y Docker Compose

Docker y Docker Compose se utilizan para contenerizar el proyecto y gestionar múltiples servicios.

#### Instrucciones para la instalación (Ubuntu):

1. **Instalar Docker**:

```bash
sudo apt install docker.io -y
```

2. **Instalar Docker Compose**:

```bash
sudo apt install docker-compose -y
```

3. **Verificación de instalación**:

```bash
docker --version
docker-compose --version
```

4. **Iniciar y habilitar Docker**:

```bash
sudo systemctl start docker
sudo systemctl enable docker
```

### 4. Editor de Código (Recomendado)

**Visual Studio Code**: [Descargar aquí](https://code.visualstudio.com/)

#### Instrucciones para la instalación (Ubuntu):

1. **Agregar el repositorio de Microsoft**:

```bash
sudo apt install software-properties-common apt-transport-https curl -y
curl https://packages.microsoft.com/keys/microsoft.asc | sudo apt-key add -
sudo add-apt-repository "deb [arch=amd64] https://packages.microsoft.com/repos/vscode stable main"
```

2. **Instalar Visual Studio Code**:

```bash
sudo apt update
sudo apt install code -y
```

3. **Verificación de instalación**:

```bash
code --version
```

4. **Extensiones recomendadas**:
   - ESLint
   - Prettier
   - PostgreSQL (`cweijan.vscode-postgresql-client2`)
   - Docker

## Herramientas Adicionales (Desarrollo)

### pgAdmin 4 (Gestión de PostgreSQL)
- **Instalador**: [Descargar pgAdmin 4](https://www.pgadmin.org/)

### Postman (Para pruebas de API)
- **Instalador**: [Descargar Postman](https://www.postman.com/)

## Instrucciones para levantar el proyecto con Docker Compose

1. **Ubica el archivo `docker-compose.yml`** en el directorio del proyecto.

2. **Levantar los contenedores** (incluyendo PostgreSQL, n8n y tu API) con el siguiente comando:

```bash
sudo docker-compose up --build
```

3. **Verificar que los servicios estén en funcionamiento**:

```bash
docker-compose ps
```

4. **Acceder a los servicios**:
   - **API**: Accede a la aplicación en `http://localhost:3000`
   - **n8n**: Accede a la interfaz de n8n en `http://localhost:5678`

## Enlaces de Descarga Oficiales

- **Node.js**: https://nodejs.org/
- **PostgreSQL**: https://www.postgresql.org/
- **Docker**: https://www.docker.com/
- **Visual Studio Code**: https://code.visualstudio.com/
- **pgAdmin**: https://www.pgadmin.org/
- **Postman**: https://www.postman.com/

