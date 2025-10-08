/**
 * Connection Quota Manager
 * Mengelola batasan jumlah client berdasarkan method login
 * KRTI 2025 - UAV Dashboard
 * 
 * QUOTA RULES:
 * - Bypass Code Login (Juri):      Maksimal 25 concurrent connections
 * - Username/Password Login (Tim): Maksimal 20 concurrent connections
 */

class ConnectionQuotaManager {
    constructor(options = {}) {
        this.quotas = {
            bypass: options.bypassQuota || 25,    // Juri KRTI
            standard: options.standardQuota || 20  // Tim/Admin
        };
        
        this.activeConnections = {
            bypass: new Map(),     // socketId -> connectionInfo
            standard: new Map()    // socketId -> connectionInfo
        };
        
        this.statistics = {
            totalConnections: 0,
            rejectedConnections: 0,
            bypassConnections: 0,
            standardConnections: 0,
            peakBypassConnections: 0,
            peakStandardConnections: 0
        };
    }
    
    /**
     * Check if new connection is allowed based on quota
     * @param {string} loginMethod - 'bypass' or 'standard'
     * @param {object} session - Express session object
     * @returns {object} { allowed: boolean, reason: string, current: number, max: number }
     */
    canConnect(loginMethod, session) {
        const type = loginMethod === 'bypass' ? 'bypass' : 'standard';
        const currentCount = this.activeConnections[type].size;
        const maxQuota = this.quotas[type];
        
        if (currentCount >= maxQuota) {
            return {
                allowed: false,
                reason: `${type === 'bypass' ? 'Bypass code' : 'Username/password'} login quota exceeded`,
                current: currentCount,
                max: maxQuota,
                waitingPosition: currentCount - maxQuota + 1
            };
        }
        
        return {
            allowed: true,
            reason: 'Connection allowed',
            current: currentCount,
            max: maxQuota,
            remaining: maxQuota - currentCount
        };
    }
    
    /**
     * Register new connection
     * @param {string} socketId - Socket.IO socket ID
     * @param {object} session - Express session object
     * @param {object} clientInfo - Client information (IP, User-Agent, etc.)
     * @returns {boolean} Success status
     */
    registerConnection(socketId, session, clientInfo = {}) {
        const loginMethod = session.bypassCode ? 'bypass' : 'standard';
        const type = loginMethod === 'bypass' ? 'bypass' : 'standard';
        
        // Check quota
        const quotaCheck = this.canConnect(loginMethod, session);
        if (!quotaCheck.allowed) {
            this.statistics.rejectedConnections++;
            return false;
        }
        
        // Register connection
        const connectionInfo = {
            socketId,
            loginMethod: type,
            username: session.username,
            userId: session.userId,
            bypassCode: session.bypassCode,
            connectedAt: Date.now(),
            lastActivity: Date.now(),
            clientInfo: {
                ip: clientInfo.ip,
                userAgent: clientInfo.userAgent
            }
        };
        
        this.activeConnections[type].set(socketId, connectionInfo);
        
        // Update statistics
        this.statistics.totalConnections++;
        if (type === 'bypass') {
            this.statistics.bypassConnections++;
            this.statistics.peakBypassConnections = Math.max(
                this.statistics.peakBypassConnections,
                this.activeConnections.bypass.size
            );
        } else {
            this.statistics.standardConnections++;
            this.statistics.peakStandardConnections = Math.max(
                this.statistics.peakStandardConnections,
                this.activeConnections.standard.size
            );
        }
        
        console.log(`✅ [QuotaManager] Connection registered: ${type} - ${socketId} (${this.activeConnections[type].size}/${this.quotas[type]})`);
        
        return true;
    }
    
    /**
     * Unregister connection when client disconnects
     * @param {string} socketId - Socket.IO socket ID
     * @returns {boolean} Success status
     */
    unregisterConnection(socketId) {
        // Check bypass connections
        if (this.activeConnections.bypass.has(socketId)) {
            this.activeConnections.bypass.delete(socketId);
            console.log(`🔌 [QuotaManager] Bypass connection disconnected: ${socketId} (${this.activeConnections.bypass.size}/${this.quotas.bypass})`);
            return true;
        }
        
        // Check standard connections
        if (this.activeConnections.standard.has(socketId)) {
            this.activeConnections.standard.delete(socketId);
            console.log(`🔌 [QuotaManager] Standard connection disconnected: ${socketId} (${this.activeConnections.standard.size}/${this.quotas.standard})`);
            return true;
        }
        
        return false;
    }
    
    /**
     * Update last activity timestamp for connection
     * @param {string} socketId - Socket.IO socket ID
     */
    updateActivity(socketId) {
        for (const [type, connections] of Object.entries(this.activeConnections)) {
            if (connections.has(socketId)) {
                const conn = connections.get(socketId);
                conn.lastActivity = Date.now();
                connections.set(socketId, conn);
                return true;
            }
        }
        return false;
    }
    
    /**
     * Get current quota status
     * @returns {object} Current quota information
     */
    getQuotaStatus() {
        return {
            quotas: { ...this.quotas },
            activeConnections: {
                bypass: {
                    count: this.activeConnections.bypass.size,
                    max: this.quotas.bypass,
                    remaining: this.quotas.bypass - this.activeConnections.bypass.size,
                    utilization: ((this.activeConnections.bypass.size / this.quotas.bypass) * 100).toFixed(1) + '%'
                },
                standard: {
                    count: this.activeConnections.standard.size,
                    max: this.quotas.standard,
                    remaining: this.quotas.standard - this.activeConnections.standard.size,
                    utilization: ((this.activeConnections.standard.size / this.quotas.standard) * 100).toFixed(1) + '%'
                }
            },
            statistics: { ...this.statistics }
        };
    }
    
    /**
     * Get all active connections
     * @returns {array} List of all active connections
     */
    getAllConnections() {
        const allConnections = [];
        
        for (const [socketId, conn] of this.activeConnections.bypass.entries()) {
            allConnections.push({
                ...conn,
                sessionDuration: Date.now() - conn.connectedAt,
                idleTime: Date.now() - conn.lastActivity
            });
        }
        
        for (const [socketId, conn] of this.activeConnections.standard.entries()) {
            allConnections.push({
                ...conn,
                sessionDuration: Date.now() - conn.connectedAt,
                idleTime: Date.now() - conn.lastActivity
            });
        }
        
        return allConnections;
    }
    
    /**
     * Remove idle connections (optional cleanup)
     * @param {number} idleTimeoutMs - Idle timeout in milliseconds (default: 30 minutes)
     * @returns {number} Number of connections removed
     */
    removeIdleConnections(idleTimeoutMs = 30 * 60 * 1000) {
        const now = Date.now();
        let removed = 0;
        
        const checkAndRemove = (connections) => {
            for (const [socketId, conn] of connections.entries()) {
                if (now - conn.lastActivity > idleTimeoutMs) {
                    connections.delete(socketId);
                    removed++;
                    console.log(`⏰ [QuotaManager] Removed idle connection: ${socketId}`);
                }
            }
        };
        
        checkAndRemove(this.activeConnections.bypass);
        checkAndRemove(this.activeConnections.standard);
        
        if (removed > 0) {
            console.log(`🧹 [QuotaManager] Cleaned up ${removed} idle connections`);
        }
        
        return removed;
    }
    
    /**
     * Get connection info for specific socket
     * @param {string} socketId - Socket.IO socket ID
     * @returns {object|null} Connection info or null if not found
     */
    getConnectionInfo(socketId) {
        if (this.activeConnections.bypass.has(socketId)) {
            return {
                ...this.activeConnections.bypass.get(socketId),
                type: 'bypass'
            };
        }
        
        if (this.activeConnections.standard.has(socketId)) {
            return {
                ...this.activeConnections.standard.get(socketId),
                type: 'standard'
            };
        }
        
        return null;
    }
}

module.exports = ConnectionQuotaManager;
