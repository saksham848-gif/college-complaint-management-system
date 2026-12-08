# ResolveX — Smart Campus Grievance Management System

ResolveX is a college complaint management platform built with HTML, CSS, vanilla JavaScript, Express, and MySQL. It provides student, staff, and admin workspaces backed by server-side role checks and MySQL-stored sessions.

## What it does

- Students can register, submit campus concerns, and see only their own complaints and their full status/remark history.
- Staff can see unassigned complaints and their own assignments, claim available work, and add status updates and remarks.
- Admins can see all complaints, assign work to active staff, review complaint counts, and manage student/staff roles and account access.
- The `/api/health` endpoint checks the MySQL connection.
- Passwords are hashed using bcrypt. Session secrets and database credentials are read from `.env`, never from browser code.

## Requirements

- Windows 10/11
- Node.js 18 or newer (the installer includes npm)
- MySQL Server 8 or newer, running locally

## Windows setup

1. Install Node.js from [nodejs.org](https://nodejs.org/) and MySQL Server from [dev.mysql.com/downloads/installer/](https://dev.mysql.com/downloads/installer/). Keep the MySQL service running.
2. Open PowerShell in this project folder.
3. Copy the environment template and set your local MySQL password:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

   Set `DB_PASSWORD` to the password you chose for MySQL. Replace `SESSION_SECRET` with a private random string of at least 32 characters. Keep `.env` private; it is ignored by Git.

4. Install the project dependencies:

   ```powershell
   npm.cmd install
   ```

5. Create the database and tables. If the MySQL command-line client is installed and available in PowerShell:

   ```powershell
   Get-Content .\sql\schema.sql | mysql -u root -p
   ```

   Enter your MySQL password when prompted. Alternatively, open `sql\schema.sql` in MySQL Workbench and execute the whole file. Use the same database name, user, and password in `.env`.

6. Create the documented demo accounts:

   ```powershell
   npm.cmd run seed
   ```

7. Start the server:

   ```powershell
   npm.cmd start
   ```

   Open <http://localhost:3000> in your browser. Login sessions are stored in the `sessions` table created by `sql\schema.sql`.

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@college.local` | `Admin123!` |
| Staff | `staff@college.local` | `Staff123!` |

Student accounts are created through the registration screen. Demo credentials are for local development only. Change them before sharing or deploying the application.

## Check that it is running

In PowerShell, with the server running:

```powershell
Invoke-RestMethod http://localhost:3000/api/health
npm.cmd test
```

The health response should be `status: ok` and `database: connected`. `npm test` runs the validation and configuration tests.

## Useful commands

```powershell
npm.cmd run dev   # Restart the development server when files change
npm.cmd start     # Start the application
npm.cmd run seed  # Create or refresh the admin and staff demo accounts
npm.cmd test      # Run automated tests
```

## API overview

All API requests use JSON and same-origin session cookies.

| Method | Endpoint | Access |
| --- | --- | --- |
| `GET` | `/api/health` | Public; verifies database connectivity |
| `POST` | `/api/auth/register` | Public; creates a student account |
| `POST` | `/api/auth/login` | Public |
| `GET` | `/api/auth/me` | Signed-in user |
| `POST` | `/api/auth/logout` | Signed-in session |
| `GET` | `/api/complaints` | Student sees own; staff sees unassigned and own; admin sees all |
| `POST` | `/api/complaints` | Student |
| `POST` | `/api/complaints/:id/claim` | Staff; claims an unassigned complaint |
| `PATCH` | `/api/complaints/:id/status` | Assigned staff or admin |
| `GET` | `/api/admin/users` | Admin |
| `PATCH` | `/api/admin/users/:id` | Admin; updates non-admin role/access |
| `POST` | `/api/admin/complaints/:id/assign` | Admin |
| `GET` | `/api/admin/overview` | Admin |

## Database tables

`sql/schema.sql` creates:

- `users` — student, staff, and administrator accounts
- `complaints` — current status, ownership, and current staff assignee
- `complaint_assignments` — assignment events, including reassignments
- `complaint_history` — status changes and staff/admin remarks

`sessions` stores serialized Express sessions and their expiry time.

## Safety notes

- New public registrations are always students. Create staff/admin accounts using the seed script or manage student/staff roles as an admin.
- Admin accounts cannot be modified from the user-management screen.
- Do not use the documented demo passwords or a development `.env` in a production deployment. Use HTTPS, a private strong session secret, least-privilege MySQL credentials, and review operational requirements before deployment.
